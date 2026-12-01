/**
 * Reproducible climate ingestion.
 *
 *   npm run data:ingest              # fetch missing batches, then build profiles
 *   npm run data:ingest -- --offline # rebuild from cached raw responses only
 *   npm run data:ingest -- --city=lagos
 *
 * Raw API responses are cached in data/raw/open-meteo/<city>/<start>_<end>.json
 * (git-ignored) so interrupted runs resume where they stopped.
 */
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { BASELINE_END_YEAR, BASELINE_START_YEAR, PLAUSIBLE, monthlyNormals } from "../src/lib/climate";
import { monthlySolar, SUNRISE_ZENITH_DEG } from "../src/lib/solar";
import type { AnswerCity, ClimateProfile, Dataset } from "../src/lib/types";

const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data", "raw", "open-meteo");
const OUT_FILE = path.join(ROOT, "src", "server", "data", "climate-profiles.json");
const MANIFEST = path.join(ROOT, "data", "answers.manifest.json");

export const DATASET_VERSION = "2026.11.1";
export const SOLAR_REFERENCE_YEAR = 2021;
const ENDPOINT = "https://archive-api.open-meteo.com/v1/archive";
const MODEL = "era5";
const VARS = { temperature: "temperature_2m_mean", wind: "wind_speed_10m_mean" } as const;
const BATCHES: [string, string][] = [
  ["1991-01-01", "2000-12-31"],
  ["2001-01-01", "2010-12-31"],
  ["2011-01-01", "2020-12-31"],
];

interface RawResponse {
  latitude: number;
  longitude: number;
  elevation: number;
  timezone: string;
  utc_offset_seconds: number;
  daily_units: Record<string, string>;
  daily: { time: string[] } & Record<string, (number | null)[]>;
}

interface CachedBatch {
  url: string;
  retrievedAt: string;
  response: RawResponse;
}

const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"] as const;
  }),
);
const OFFLINE = args.has("offline");
const ONLY = args.get("city");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const exists = (p: string) =>
  access(p).then(
    () => true,
    () => false,
  );

function buildUrl(city: AnswerCity, start: string, end: string) {
  const u = new URL(ENDPOINT);
  u.searchParams.set("latitude", String(city.lat));
  u.searchParams.set("longitude", String(city.lon));
  u.searchParams.set("start_date", start);
  u.searchParams.set("end_date", end);
  u.searchParams.set("daily", `${VARS.temperature},${VARS.wind}`);
  u.searchParams.set("models", MODEL);
  u.searchParams.set("timezone", city.timeZone);
  u.searchParams.set("temperature_unit", "celsius");
  u.searchParams.set("wind_speed_unit", "kmh");
  if (process.env.OPEN_METEO_API_KEY) u.searchParams.set("apikey", process.env.OPEN_METEO_API_KEY);
  return u;
}

/** Strip credentials before writing a URL into a cache or dataset file. */
const publicUrl = (u: URL) => {
  const c = new URL(u);
  c.searchParams.delete("apikey");
  return c.toString();
};

async function fetchBatch(city: AnswerCity, start: string, end: string): Promise<CachedBatch> {
  const file = path.join(RAW_DIR, city.id, `${start}_${end}.json`);
  if (await exists(file)) return JSON.parse(await readFile(file, "utf8"));
  if (OFFLINE) throw new Error(`Missing cached batch ${file} (offline mode)`);

  const url = buildUrl(city, start, end);
  for (let attempt = 1; attempt <= 30; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "climate-guesser-ingest/1.0" } });
    if (res.status === 429) {
      const body = await res.text();
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const waitMs = Number.isFinite(reset) && reset > 0 ? Math.max(5_000, reset * 1000 - Date.now() + 2_000) : 65_000;
      const capped = Math.min(waitMs, 10 * 60_000);
      console.warn(`  429 for ${city.id} ${start}: ${body.slice(0, 120)} — waiting ${Math.round(capped / 1000)} s`);
      await sleep(capped);
      continue;
    }
    if (!res.ok) {
      const body = await res.text();
      if (res.status >= 500 && attempt < 5) {
        console.warn(`  ${res.status} for ${city.id}, retrying`);
        await sleep(5_000 * attempt);
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${city.id} ${start}: ${body.slice(0, 300)}`);
    }
    const response = (await res.json()) as RawResponse;
    const batch: CachedBatch = { url: publicUrl(url), retrievedAt: new Date().toISOString(), response };
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(batch));
    // Stay well inside the per-minute budget.
    const remaining = Number(res.headers.get("x-ratelimit-remaining"));
    if (Number.isFinite(remaining) && remaining < 120) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const wait = Number.isFinite(reset) ? Math.max(1_000, reset * 1000 - Date.now() + 1_000) : 60_000;
      console.log(`  rate budget low (${remaining.toFixed(0)}), pausing ${Math.round(wait / 1000)} s`);
      await sleep(Math.min(wait, 65_000));
    } else {
      await sleep(400);
    }
    return batch;
  }
  throw new Error(`Gave up on ${city.id} ${start} after repeated rate limiting`);
}

function roundTo(v: number, d = 2) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST, "utf8")) as { cities: AnswerCity[] };
  const cities = manifest.cities.filter((c) => !ONLY || c.id === ONLY);
  if (cities.length === 0) throw new Error(`No city matches ${ONLY}`);

  const profiles: ClimateProfile[] = [];
  const retrievedTimes: string[] = [];
  const problems: string[] = [];

  for (const [i, city] of cities.entries()) {
    console.log(`[${i + 1}/${cities.length}] ${city.id}`);
    const batches: CachedBatch[] = [];
    for (const [start, end] of BATCHES) batches.push(await fetchBatch(city, start, end));
    retrievedTimes.push(...batches.map((b) => b.retrievedAt));

    const r0 = batches[0].response;
    for (const b of batches) {
      if (b.response.daily_units[VARS.temperature] !== "°C") problems.push(`${city.id}: unexpected temp unit`);
      if (b.response.daily_units[VARS.wind] !== "km/h") problems.push(`${city.id}: unexpected wind unit`);
      if (b.response.timezone !== city.timeZone) problems.push(`${city.id}: timezone ${b.response.timezone}`);
    }
    const dates = batches.flatMap((b) => b.response.daily.time);
    const temps = batches.flatMap((b) => b.response.daily[VARS.temperature]);
    const winds = batches.flatMap((b) => b.response.daily[VARS.wind]);

    const t = monthlyNormals(dates, temps, PLAUSIBLE.temperatureC);
    const w = monthlyNormals(dates, winds, PLAUSIBLE.windKmh);
    if (t.means.some((m) => m === null) || w.means.some((m) => m === null)) {
      problems.push(`${city.id}: a calendar month failed the 27-valid-year rule — city excluded`);
      continue;
    }

    profiles.push({
      ...city,
      elevationM: r0.elevation,
      gridLat: r0.latitude,
      gridLon: r0.longitude,
      tempC: t.means.map((v) => roundTo(v as number, 2)),
      windKmh: w.means.map((v) => roundTo(v as number, 2)),
      solar: monthlySolar(SOLAR_REFERENCE_YEAR, city.lat, city.lon, city.stdOffsetMinutes).map((s) => ({
        ...s,
        sunriseMin: s.sunriseMin === null ? null : roundTo(s.sunriseMin, 1),
        sunsetMin: s.sunsetMin === null ? null : roundTo(s.sunsetMin, 1),
        daylightMin: roundTo(s.daylightMin, 1),
      })),
      coverage: {
        tempValidYears: t.validYears,
        windValidYears: w.validYears,
        excludedMonthYears: new Set([...t.excludedMonthYears, ...w.excludedMonthYears]).size,
        rejectedDailyValues: t.rejectedDailyValues + w.rejectedDailyValues,
      },
    });
  }

  if (ONLY) {
    console.log(JSON.stringify(profiles[0], null, 2));
    console.log("Single-city run: dataset file not written.");
    return;
  }

  const allTemps = profiles.flatMap((p) => p.tempC);
  const lo = Math.floor((Math.min(...allTemps) - 3) / 5) * 5;
  const hi = Math.ceil((Math.max(...allTemps) + 3) / 5) * 5;

  const dataset: Dataset = {
    meta: {
      datasetVersion: DATASET_VERSION,
      label: "1991–2020 reanalysis averages",
      generatedAt: new Date().toISOString(),
      retrievedAt: retrievedTimes.sort().at(-1) ?? new Date().toISOString(),
      baseline: { start: `${BASELINE_START_YEAR}-01-01`, end: `${BASELINE_END_YEAR}-12-31` },
      source: {
        provider: "Open-Meteo Historical Weather API",
        endpoint: ENDPOINT,
        model: "ERA5 (ECMWF reanalysis, ~0.25° grid) via models=era5",
        variables: { temperature: VARS.temperature, wind: VARS.wind },
        units: { temperature: "°C", wind: "km/h" },
        localDayPolicy:
          "Daily values aggregated by Open-Meteo over local civil days in each city's IANA time zone (timezone=<IANA>).",
        elevationPolicy:
          "No elevation parameter sent; Open-Meteo applies its default statistical downscaling to its 90 m DEM elevation at the requested coordinates. The elevation it used is recorded per city.",
        license: "Data CC BY 4.0 (Open-Meteo, Copernicus ERA5). Hosted free API: non-commercial use.",
      },
      solar: {
        algorithm:
          "NOAA Solar Calculator equations (Meeus) with solareqns.PDF hour-angle method, 3-step event-time refinement",
        zenithDeg: SUNRISE_ZENITH_DEG,
        referenceYear: SOLAR_REFERENCE_YEAR,
        dayOfMonth: 15,
        timeBasis: "Local standard time (fixed standard UTC offset, no DST)",
      },
      chartDomainC: [lo, hi],
      fixture: false,
    },
    cities: profiles,
  };

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(dataset, null, 1) + "\n");
  console.log(`Wrote ${profiles.length} profiles to ${path.relative(ROOT, OUT_FILE)} (domain ${lo}…${hi} °C)`);
  if (problems.length) {
    console.warn("Problems:\n  " + problems.join("\n  "));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
