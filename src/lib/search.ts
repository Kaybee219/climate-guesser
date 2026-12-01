/** City catalog search: accent-insensitive, prefix-first, population-ranked. */

export type CatalogRow = [name: string, region: string, country: string, lat: number, lon: number, pop: number];

export interface IndexedCity {
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  pop: number;
  key: string;
  full: string;
}

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[ʻ’'`]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function indexCatalog(rows: CatalogRow[]): IndexedCity[] {
  return rows.map(([name, region, country, lat, lon, pop]) => ({
    name,
    region,
    country,
    lat,
    lon,
    pop,
    key: normalize(name),
    full: normalize(`${name} ${region} ${country}`),
  }));
}

export function cityLabel(c: Pick<IndexedCity, "name" | "region" | "country">): string {
  return [c.name, c.region && c.region !== c.name ? c.region : null, c.country].filter(Boolean).join(", ");
}

export function searchCities(index: IndexedCity[], query: string, limit = 8): IndexedCity[] {
  const q = normalize(query.replace(/,/g, " "));
  if (!q) return [];
  const scored: { c: IndexedCity; s: number }[] = [];
  for (const c of index) {
    let s: number;
    if (c.key === q) s = 0;
    else if (c.key.startsWith(q)) s = 1;
    else if (c.key.split(/[ -]/).some((w) => w.startsWith(q))) s = 2;
    else if (q.includes(" ") && c.full.includes(q)) s = 3;
    else if (q.length >= 3 && c.key.includes(q)) s = 4;
    else continue;
    scored.push({ c, s });
  }
  scored.sort((a, b) => a.s - b.s || b.c.pop - a.c.pop);
  return scored.slice(0, limit).map((x) => x.c);
}
