/**
 * Builds the public, searchable city catalog and basemap from Natural Earth.
 *
 *   npm run data:catalog
 *
 * Inputs (public domain, Natural Earth):
 *  - data/raw/natural-earth/ne_10m_populated_places_simple.geojson
 *    (downloaded automatically if missing, from the Natural Earth GitHub mirror)
 *  - world-atlas/countries-110m.json (Natural Earth 1:110m admin-0, TopoJSON)
 *
 * Outputs (served statically, lazily loaded by the round screen):
 *  - public/data/cities.json         compact array, sorted by population
 *  - public/data/countries-110m.json basemap
 *
 * The catalog intentionally contains thousands of places and carries no flag
 * for which cities are in the private answer pool.
 */
import { mkdir, readFile, writeFile, copyFile, access } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "data", "raw", "natural-earth", "ne_10m_populated_places_simple.geojson");
const SRC_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson";
const OUT_DIR = path.join(ROOT, "public", "data");

interface NEFeature {
  properties: {
    name: string;
    nameascii: string;
    adm1name: string | null;
    adm0name: string;
    pop_max: number;
  };
  geometry: { coordinates: [number, number] };
}

/** Compact row: [name, region, country, lat, lon, population] */
export type CatalogRow = [string, string, string, number, number, number];

async function ensureSource() {
  try {
    await access(SRC);
  } catch {
    console.log(`Downloading ${SRC_URL}`);
    const res = await fetch(SRC_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching Natural Earth places`);
    await mkdir(path.dirname(SRC), { recursive: true });
    await writeFile(SRC, Buffer.from(await res.arrayBuffer()));
  }
}

async function main() {
  await ensureSource();
  const geo = JSON.parse(await readFile(SRC, "utf8")) as { features: NEFeature[] };
  const seen = new Set<string>();
  const rows: CatalogRow[] = [];
  for (const f of geo.features) {
    const p = f.properties;
    const [lon, lat] = f.geometry.coordinates;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const name = (p.name || p.nameascii || "").trim();
    if (!name) continue;
    const region = (p.adm1name ?? "").trim();
    const country = (p.adm0name ?? "").trim();
    const key = `${name}|${region}|${country}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push([
      name,
      region,
      country,
      Math.round(lat * 1e4) / 1e4,
      Math.round(lon * 1e4) / 1e4,
      Math.max(0, p.pop_max | 0),
    ]);
  }
  rows.sort((a, b) => b[5] - a[5]);

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(
    path.join(OUT_DIR, "cities.json"),
    JSON.stringify({
      source: "Natural Earth 1:10m Populated Places (public domain)",
      fields: ["name", "region", "country", "lat", "lon", "population"],
      rows,
    }),
  );
  await copyFile(
    path.join(ROOT, "node_modules", "world-atlas", "countries-110m.json"),
    path.join(OUT_DIR, "countries-110m.json"),
  );
  console.log(`Wrote ${rows.length} catalog cities and the 1:110m basemap to public/data/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
