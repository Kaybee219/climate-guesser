/**
 * Offline dataset verification (runs in CI).
 *
 *   npm run data:verify
 *
 * Checks schema, pool composition, time-zone offsets, coverage, plausibility,
 * solar sanity, seasonal patterns against approximate published normals,
 * catalog coverage, and that no private answer data sits in public/.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { normalize } from "../src/lib/search";
import { haversineKm } from "../src/lib/geo";
import { MIN_VALID_YEARS } from "../src/lib/climate";
import type { AnswerCity, Dataset } from "../src/lib/types";

const ROOT = path.resolve(__dirname, "..");
const dataset = JSON.parse(readFileSync(path.join(ROOT, "src/server/data/climate-profiles.json"), "utf8")) as Dataset;
const manifest = JSON.parse(readFileSync(path.join(ROOT, "data/answers.manifest.json"), "utf8")) as {
  cities: AnswerCity[];
};
const catalog = JSON.parse(readFileSync(path.join(ROOT, "public/data/cities.json"), "utf8")) as {
  rows: [string, string, string, number, number, number][];
};

const failures: string[] = [];
const warnings: string[] = [];
let checks = 0;
const check = (ok: boolean, msg: string) => {
  checks++;
  if (!ok) failures.push(msg);
};

/** Approximate 1991–2020 station normals (°C) from national met services, used as a sanity band. */
const REFERENCE: Record<string, { month: number; c: number }[]> = {
  reykjavik: [
    { month: 0, c: 0.0 },
    { month: 6, c: 11.6 },
  ], // Icelandic Met Office
  lagos: [
    { month: 0, c: 27.4 },
    { month: 7, c: 25.6 },
  ], // NiMet / WMO
  nairobi: [
    { month: 1, c: 19.6 },
    { month: 6, c: 16.2 },
  ], // Kenya Met Dept / WMO
  "cape-town": [
    { month: 1, c: 21.4 },
    { month: 6, c: 12.7 },
  ], // SAWS
  tokyo: [
    { month: 0, c: 5.4 },
    { month: 7, c: 26.9 },
  ], // JMA
  dallas: [
    { month: 0, c: 8.2 },
    { month: 6, c: 30.4 },
  ], // NOAA NCEI (DFW)
  lima: [
    { month: 1, c: 23.0 },
    { month: 7, c: 16.5 },
  ], // SENAMHI / WMO
  dubai: [
    { month: 0, c: 19.4 },
    { month: 6, c: 35.6 },
  ], // NCM UAE
  moscow: [
    { month: 0, c: -6.2 },
    { month: 6, c: 19.7 },
  ], // Roshydromet
  singapore: [
    { month: 0, c: 26.7 },
    { month: 4, c: 28.6 },
  ], // MSS
};
const REF_TOLERANCE_C = 4;

function offsetMinutes(timeZone: string, iso: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(new Date(iso));
  const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

// 1. Meta
const meta = dataset.meta;
check(meta.label === "1991–2020 reanalysis averages", "meta.label must be '1991–2020 reanalysis averages'");
check(meta.baseline.start === "1991-01-01" && meta.baseline.end === "2020-12-31", "baseline must be 1991–2020");
check(meta.source.variables.temperature === "temperature_2m_mean", "temperature variable id");
check(meta.source.variables.wind === "wind_speed_10m_mean", "wind variable id");
check(Array.isArray(meta.chartDomainC) && meta.chartDomainC[0] < meta.chartDomainC[1], "chart domain");
if (meta.fixture) warnings.push("Dataset is a DEVELOPMENT FIXTURE — production builds will refuse it.");

// 2. Pool composition
const cities = dataset.cities;
check(cities.length >= 30, `need ≥30 cities, have ${cities.length}`);
check(new Set(cities.map((c) => c.id)).size === cities.length, "duplicate city ids");
const continents = new Set(cities.map((c) => c.continent));
check(continents.size >= 6, `need 6 inhabited continents, have ${[...continents].join(", ")}`);
check(cities.some((c) => c.lat < 0) && cities.some((c) => c.lat > 0), "need both hemispheres");
check(
  cities.some((c) => Math.abs(c.lat) < 10),
  "need an equatorial city",
);
check(
  cities.some((c) => Math.abs(c.lat) > 60),
  "need a high-latitude city",
);
check(
  cities.some((c) => c.stdOffsetMinutes % 60 !== 0),
  "need a fractional-offset city",
);
const missing = manifest.cities.filter((m) => !cities.some((c) => c.id === m.id));
if (missing.length) warnings.push(`Manifest cities without profiles: ${missing.map((m) => m.id).join(", ")}`);

for (const c of cities) {
  const tag = `[${c.id}]`;
  // 3. Schema + finite
  for (const k of ["tempC", "windKmh", "solar"] as const)
    check(c[k]?.length === 12, `${tag} ${k} must have 12 entries`);
  check([...c.tempC, ...c.windKmh, c.lat, c.lon, c.elevationM].every(Number.isFinite), `${tag} non-finite value`);
  check(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, `${tag} coordinates out of range`);
  check(haversineKm(c, { lat: c.gridLat, lon: c.gridLon }) < 40, `${tag} ERA5 grid cell > 40 km from city`);

  // 4. Time zone offsets: standard = smaller of Jan/Jul offsets (no negative-DST zones in pool).
  const jan = offsetMinutes(c.timeZone, "2021-01-15T12:00:00Z");
  const jul = offsetMinutes(c.timeZone, "2021-07-15T12:00:00Z");
  check(
    Math.min(jan, jul) === c.stdOffsetMinutes,
    `${tag} std offset ${c.stdOffsetMinutes} ≠ IANA ${Math.min(jan, jul)}`,
  );

  // 5. Coverage
  check(
    c.coverage.tempValidYears.every((n) => n >= MIN_VALID_YEARS) &&
      c.coverage.windValidYears.every((n) => n >= MIN_VALID_YEARS),
    `${tag} a month has < ${MIN_VALID_YEARS} valid years`,
  );

  // 6. Plausibility
  check(
    c.tempC.every((t) => t > -45 && t < 42),
    `${tag} implausible monthly temperature`,
  );
  check(
    c.windKmh.every((w) => w >= 0 && w < 70),
    `${tag} implausible monthly wind`,
  );

  // 7. Seasonal pattern by hemisphere (outside the tropics).
  const warm = c.tempC.indexOf(Math.max(...c.tempC));
  if (c.lat > 23.5) check(warm >= 4 && warm <= 8, `${tag} northern city warmest in month ${warm + 1}`);
  if (c.lat < -23.5) check(warm <= 2 || warm >= 10, `${tag} southern city warmest in month ${warm + 1}`);

  // 8. Solar sanity
  for (const [i, s] of c.solar.entries()) {
    const st = `${tag} solar month ${i + 1}`;
    check(s.daylightMin >= 0 && s.daylightMin <= 1440, `${st} daylight out of range`);
    if (s.state !== "normal") {
      check(Math.abs(c.lat) > 65, `${st} polar state at |lat| ${Math.abs(c.lat)}`);
      check(s.sunriseMin === null && s.sunsetMin === null, `${st} polar state must not carry clock times`);
    } else {
      check(s.sunriseMin! < s.sunsetMin!, `${st} sunrise after sunset`);
      const noon = (s.sunriseMin! + s.sunsetMin!) / 2;
      check(Math.abs(noon - 720) < 150, `${st} solar noon ${noon.toFixed(0)} min is > 2.5 h from 12:00`);
    }
  }
  if (Math.abs(c.lat) < 5) {
    const d = c.solar.map((s) => s.daylightMin);
    check(Math.max(...d) - Math.min(...d) < 40, `${tag} equatorial daylight varies too much`);
  }

  // 9. Reference normals
  for (const r of REFERENCE[c.id] ?? []) {
    const diff = c.tempC[r.month] - r.c;
    check(
      Math.abs(diff) <= REF_TOLERANCE_C,
      `${tag} month ${r.month + 1}: ${c.tempC[r.month].toFixed(1)} °C vs reference ${r.c} °C (Δ ${diff.toFixed(1)})`,
    );
    if (Math.abs(diff) > 2)
      warnings.push(
        `${tag} month ${r.month + 1} differs from station normal by ${diff.toFixed(1)} °C (ERA5 grid cell)`,
      );
  }

  // 10. Catalog must contain the city so search can find it.
  const n = normalize(c.name);
  check(
    catalog.rows.some((r) => normalize(r[0]) === n && haversineKm(c, { lat: r[3], lon: r[4] }) < 60),
    `${tag} not found in public city catalog`,
  );
}

// 11. Answer data must not appear in public assets.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
for (const file of walk(path.join(ROOT, "public"))) {
  const text = readFileSync(file, "utf8");
  for (const marker of ["stdOffsetMinutes", "windKmh", "tempC", "datasetVersion", "answers.manifest"]) {
    check(!text.includes(marker), `${path.relative(ROOT, file)} contains private marker "${marker}"`);
  }
}

console.log(`Dataset ${meta.datasetVersion}: ${cities.length} cities, ${checks} checks`);
for (const w of warnings) console.log(`  warn: ${w}`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n  ` + failures.join("\n  "));
  process.exit(1);
}
console.log("All dataset checks passed.");
