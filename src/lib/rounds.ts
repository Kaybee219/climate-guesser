/**
 * Deterministic selection of distinct answer cities for one game.
 *
 * Variety rules, strongest first:
 *  1. "continents"  – every city from a different continent.
 *  2. "hemispheres" – at least one city north and one south of the equator.
 *  3. "zones"       – at least one tropical city (|lat| < 23.44°) and one
 *                     city poleward of 40°.
 *
 * Fallback: try up to MAX_ATTEMPTS seeded shuffles with all rules. If none
 * satisfies them, drop the weakest remaining rule ("zones", then
 * "hemispheres", then "continents") and try again. The final fallback is
 * simply the first N distinct cities of a seeded shuffle. The rules that were
 * relaxed are returned so they can be logged and tested.
 */

export interface PoolCity {
  id: string;
  continent: string;
  lat: number;
}

export type VarietyRule = "continents" | "hemispheres" | "zones";

const RULE_ORDER: VarietyRule[] = ["continents", "hemispheres", "zones"];
const MAX_ATTEMPTS = 200;
const TROPIC_DEG = 23.44;

/** 32-bit string hash → seed (xmur3). */
export function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

/** Small, fast, seedable PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function satisfies(set: PoolCity[], rules: VarietyRule[]): boolean {
  if (rules.includes("hemispheres")) {
    if (!set.some((c) => c.lat > 0) || !set.some((c) => c.lat < 0)) return false;
  }
  if (rules.includes("zones")) {
    if (!set.some((c) => Math.abs(c.lat) < TROPIC_DEG) || !set.some((c) => Math.abs(c.lat) >= 40)) return false;
  }
  return true;
}

function pick(order: PoolCity[], n: number, distinctContinents: boolean): PoolCity[] | null {
  const out: PoolCity[] = [];
  const used = new Set<string>();
  for (const c of order) {
    if (distinctContinents && used.has(c.continent)) continue;
    out.push(c);
    used.add(c.continent);
    if (out.length === n) return out;
  }
  return null;
}

export interface Selection {
  ids: string[];
  relaxed: VarietyRule[];
}

export function selectRounds(pool: readonly PoolCity[], n: number, seed: string): Selection {
  const ids = new Set(pool.map((c) => c.id));
  if (ids.size !== pool.length) throw new Error("Pool contains duplicate city IDs");
  if (pool.length < n) throw new Error(`Pool has ${pool.length} cities; need ${n}`);

  const rand = mulberry32(hashSeed(seed));
  const active = [...RULE_ORDER];
  const relaxed: VarietyRule[] = [];

  while (true) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const order = seededShuffle(pool, rand);
      const set = pick(order, n, active.includes("continents"));
      if (set && satisfies(set, active)) return { ids: set.map((c) => c.id), relaxed };
    }
    const drop = active.pop();
    if (!drop) break;
    relaxed.push(drop);
  }
  // Unreachable while pool.length >= n, kept for type safety.
  return {
    ids: seededShuffle(pool, rand)
      .slice(0, n)
      .map((c) => c.id),
    relaxed,
  };
}
