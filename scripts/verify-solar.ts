/**
 * Cross-checks our NOAA-based sun times against Open-Meteo's independent
 * daily sunrise/sunset for the same dates, both expressed in UTC.
 *
 *   npm run data:verify-solar   (needs network; not run in CI)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { solarDay } from "../src/lib/solar";
import type { AnswerCity } from "../src/lib/types";

const ROOT = path.resolve(__dirname, "..");
const YEAR = 2021;
const TOLERANCE_MIN = 3;
const SPOT = [
  "reykjavik",
  "tromso",
  "singapore",
  "nairobi",
  "mumbai",
  "kathmandu",
  "adelaide",
  "cape-town",
  "anchorage",
  "suva",
];

const manifest = JSON.parse(readFileSync(path.join(ROOT, "data/answers.manifest.json"), "utf8")) as {
  cities: AnswerCity[];
};

async function main() {
  let worst = 0;
  let compared = 0;
  const failures: string[] = [];
  for (const id of SPOT) {
    const c = manifest.cities.find((x) => x.id === id)!;
    const u = new URL("https://archive-api.open-meteo.com/v1/archive");
    u.searchParams.set("latitude", String(c.lat));
    u.searchParams.set("longitude", String(c.lon));
    u.searchParams.set("start_date", `${YEAR}-01-01`);
    u.searchParams.set("end_date", `${YEAR}-12-31`);
    u.searchParams.set("daily", "sunrise,sunset");
    u.searchParams.set("timezone", "GMT");
    const res = await fetch(u);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${id}`);
    const data = (await res.json()) as { daily: { time: string[]; sunrise: string[]; sunset: string[] } };
    const rows: string[] = [];
    for (let m = 1; m <= 12; m++) {
      const date = `${YEAR}-${String(m).padStart(2, "0")}-15`;
      const i = data.daily.time.indexOf(date);
      const ours = solarDay(YEAR, m, 15, c.lat, c.lon, 0);
      const toMin = (iso: string) => {
        const t = new Date(`${iso}:00Z`).getTime();
        return (t - Date.UTC(YEAR, m - 1, 15)) / 60000;
      };
      if (ours.state !== "normal") {
        rows.push(`${date} ours=${ours.state} theirs=${data.daily.sunrise[i]}/${data.daily.sunset[i]}`);
        continue;
      }
      const rise = toMin(data.daily.sunrise[i]);
      const set = toMin(data.daily.sunset[i]);
      // Compare modulo one day: events can fall on the adjacent UTC date.
      const d = (a: number, b: number) => Math.abs(((((a - b + 720) % 1440) + 1440) % 1440) - 720);
      const dr = d(ours.sunriseMin!, rise);
      const ds = d(ours.sunsetMin!, set);
      worst = Math.max(worst, dr, ds);
      compared += 2;
      if (dr > TOLERANCE_MIN || ds > TOLERANCE_MIN) {
        failures.push(`${id} ${date}: Δrise ${dr.toFixed(1)} min, Δset ${ds.toFixed(1)} min`);
      }
    }
    console.log(`${id.padEnd(10)} ok${rows.length ? "  polar: " + rows.join("; ") : ""}`);
  }
  console.log(`Compared ${compared} events; worst difference ${worst.toFixed(1)} min (tolerance ${TOLERANCE_MIN}).`);
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
