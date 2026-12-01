export type TempUnit = "C" | "F";
export type SpeedUnit = "kmh" | "mph";

export const KM_PER_MILE = 1.609344;

export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
export const kmhToMph = (kmh: number) => kmh / KM_PER_MILE;

export function convertTemp(c: number, unit: TempUnit): number {
  return unit === "F" ? cToF(c) : c;
}

export function convertSpeed(kmh: number, unit: SpeedUnit): number {
  return unit === "mph" ? kmhToMph(kmh) : kmh;
}

export function formatTemp(c: number, unit: TempUnit, digits = 1): string {
  const v = convertTemp(c, unit);
  // Avoid "-0.0".
  const fixed = v.toFixed(digits);
  const clean = Number(fixed) === 0 ? (0).toFixed(digits) : fixed;
  return `${clean.replace("-", "−")} °${unit}`;
}

export function formatSpeed(kmh: number, unit: SpeedUnit, digits = 1): string {
  return `${convertSpeed(kmh, unit).toFixed(digits)} ${unit === "mph" ? "mph" : "km/h"}`;
}

/** Format minutes since local midnight as a 24-hour clock, flagging day shifts. */
export function formatClock(minutes: number): string {
  const dayShift = Math.floor(minutes / 1440);
  const m = Math.round(((minutes % 1440) + 1440) % 1440);
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  const base = `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  if (dayShift === 0) return base;
  return `${base} (${dayShift > 0 ? "+" : "−"}${Math.abs(dayShift)} day)`;
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")} min`;
}
