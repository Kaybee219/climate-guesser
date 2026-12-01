/**
 * Turns daily reanalysis values into 30-year monthly normals.
 *
 * Method (per variable):
 *  1. Reject non-finite and physically implausible daily values.
 *  2. For each (year, month), average the valid daily values. The month-year
 *     counts only if ≥90% of its calendar days are valid.
 *  3. For each calendar month, average the valid month-year means. The month
 *     is published only if ≥27 of the 30 years are valid.
 */

export const MIN_DAILY_COVERAGE = 0.9;
export const MIN_VALID_YEARS = 27;
export const BASELINE_START_YEAR = 1991;
export const BASELINE_END_YEAR = 2020;

export interface PlausibleRange {
  min: number;
  max: number;
}

export const PLAUSIBLE = {
  temperatureC: { min: -70, max: 50 },
  windKmh: { min: 0, max: 150 },
} satisfies Record<string, PlausibleRange>;

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface MonthlyNormalResult {
  /** 12 values, Jan..Dec; null if the month failed coverage rules. */
  means: (number | null)[];
  /** Valid years contributing to each calendar month. */
  validYears: number[];
  /** Month-years excluded for low daily coverage, e.g. "1994-02". */
  excludedMonthYears: string[];
  rejectedDailyValues: number;
  totalDailyValues: number;
}

export function monthlyNormals(
  dates: string[],
  values: (number | null)[],
  range: PlausibleRange,
  startYear = BASELINE_START_YEAR,
  endYear = BASELINE_END_YEAR,
): MonthlyNormalResult {
  if (dates.length !== values.length) {
    throw new Error(`dates (${dates.length}) and values (${values.length}) differ in length`);
  }
  // key "YYYY-MM" -> { sum, n }
  const buckets = new Map<string, { sum: number; n: number }>();
  let rejected = 0;
  const seen = new Set<string>();
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    if (seen.has(d)) throw new Error(`Duplicate date ${d}`);
    seen.add(d);
    const year = Number(d.slice(0, 4));
    if (year < startYear || year > endYear) continue;
    const v = values[i];
    const key = d.slice(0, 7);
    const b = buckets.get(key) ?? { sum: 0, n: 0 };
    buckets.set(key, b);
    if (v === null || typeof v !== "number" || !Number.isFinite(v) || v < range.min || v > range.max) {
      rejected++;
      continue;
    }
    b.sum += v;
    b.n += 1;
  }

  const means: (number | null)[] = [];
  const validYears: number[] = [];
  const excluded: string[] = [];
  const total = endYear - startYear + 1;
  for (let m = 1; m <= 12; m++) {
    let sum = 0;
    let n = 0;
    for (let y = startYear; y <= endYear; y++) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const b = buckets.get(key);
      const coverage = b ? b.n / daysInMonth(y, m) : 0;
      if (!b || coverage < MIN_DAILY_COVERAGE) {
        excluded.push(key);
        continue;
      }
      sum += b.sum / b.n;
      n += 1;
    }
    validYears.push(n);
    means.push(n >= Math.min(MIN_VALID_YEARS, total) ? sum / n : null);
  }
  return {
    means,
    validYears,
    excludedMonthYears: excluded,
    rejectedDailyValues: rejected,
    totalDailyValues: dates.length,
  };
}

export const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
