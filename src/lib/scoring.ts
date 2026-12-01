export const ROUNDS_PER_GAME = 5;
export const MAX_ROUND_POINTS = 5000;
export const MAX_GAME_POINTS = ROUNDS_PER_GAME * MAX_ROUND_POINTS;
export const PERFECT_RADIUS_KM = 25;
export const DECAY_KM = 1800;

/**
 * Points for one round, from the full-precision great-circle distance.
 * - Within 25 km: 5,000.
 * - Beyond: round(4999 * exp(-(d - 25) / 1800)), bounded to 0–4,999.
 */
export function scoreForDistance(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new RangeError(`Invalid distance: ${distanceKm}`);
  }
  if (distanceKm <= PERFECT_RADIUS_KM) return MAX_ROUND_POINTS;
  const raw = Math.round(4999 * Math.exp(-(distanceKm - PERFECT_RADIUS_KM) / DECAY_KM));
  return Math.min(4999, Math.max(0, raw));
}
