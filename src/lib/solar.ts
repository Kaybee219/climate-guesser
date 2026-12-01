/**
 * Sunrise / sunset using the NOAA Solar Calculator equations (see
 * solarParams), with the standard sunrise/sunset zenith of 90.833°
 * (refraction + solar disc radius) and the hour-angle method from
 * https://gml.noaa.gov/grad/solcalc/solareqns.PDF.
 *
 * Times are computed in UTC minutes after midnight of the given calendar date,
 * then shifted by a fixed standard UTC offset (no daylight-saving time).
 */

export const SUNRISE_ZENITH_DEG = 90.833;

export type SolarState = "normal" | "polar_day" | "polar_night";

export interface SolarDay {
  state: SolarState;
  /** Minutes after local-standard-time midnight of the date. May be <0 or ≥1440. */
  sunriseMin: number | null;
  sunsetMin: number | null;
  /** Elapsed daylight in minutes (1440 for polar day, 0 for polar night). */
  daylightMin: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function dayOfYear(year: number, month: number, day: number): number {
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
}

/**
 * Equation of time (minutes) and declination (radians) at a UTC hour of the
 * date, using the NOAA Solar Calculator equations (after Meeus, "Astronomical
 * Algorithms"): https://gml.noaa.gov/grad/solcalc/calcdetails.html
 *
 * The shorter Fourier fit in NOAA's solareqns.PDF was evaluated first but its
 * declination drifts by up to ~0.4° near the equinoxes, which moves sunrise by
 * 5–13 minutes at 64–70° latitude, so this module uses the full series.
 */
export function solarParams(year: number, doy: number, utcHour: number) {
  const jd = Date.UTC(year, 0, 1) / 86_400_000 + 2440587.5 + (doy - 1) + utcHour / 24;
  const T = (jd - 2451545) / 36525;
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) +
    Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda)));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTime =
    4 *
    deg(
      y * Math.sin(2 * rad(L0)) -
        2 * e * Math.sin(rad(M)) +
        4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) -
        0.5 * y * y * Math.sin(4 * rad(L0)) -
        1.25 * e * e * Math.sin(2 * rad(M)),
    );
  return { eqTime, decl };
}

/** cos(hour angle) at the sunrise zenith; >1 = polar night, <-1 = polar day. */
function cosHourAngle(latDeg: number, decl: number) {
  const lat = rad(latDeg);
  return Math.cos(rad(SUNRISE_ZENITH_DEG)) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
}

/** One event in UTC minutes, refined by re-evaluating the sun's position at the event time. */
function eventUtcMinutes(
  year: number,
  doy: number,
  latDeg: number,
  lonDeg: number,
  kind: "rise" | "set",
): number | "polar_day" | "polar_night" {
  let hour = kind === "rise" ? 6 : 18;
  let minutes = 0;
  for (let i = 0; i < 3; i++) {
    const { eqTime, decl } = solarParams(year, doy, hour);
    const c = cosHourAngle(latDeg, decl);
    if (c > 1) return "polar_night";
    if (c < -1) return "polar_day";
    const ha = deg(Math.acos(c));
    minutes = kind === "rise" ? 720 - 4 * (lonDeg + ha) - eqTime : 720 - 4 * (lonDeg - ha) - eqTime;
    hour = minutes / 60;
  }
  return minutes;
}

export function solarDay(
  year: number,
  month: number,
  day: number,
  latDeg: number,
  lonDeg: number,
  stdOffsetMinutes: number,
): SolarDay {
  const doy = dayOfYear(year, month, day);
  const rise = eventUtcMinutes(year, doy, latDeg, lonDeg, "rise");
  const set = eventUtcMinutes(year, doy, latDeg, lonDeg, "set");
  if (typeof rise !== "number" || typeof set !== "number") {
    // Decide by the noon declination so both events agree.
    const { decl } = solarParams(year, doy, 12 - lonDeg / 15);
    const c = cosHourAngle(latDeg, decl);
    const state: SolarState = c > 1 ? "polar_night" : "polar_day";
    return {
      state,
      sunriseMin: null,
      sunsetMin: null,
      daylightMin: state === "polar_day" ? 1440 : 0,
    };
  }
  // Re-anchor so solar noon falls on the requested local date. Solar noon in UTC
  // is ~720 - 4*lon; local noon = that + offset, which should be within ±12 h of 720.
  let sunrise = rise + stdOffsetMinutes;
  let sunset = set + stdOffsetMinutes;
  const noonLocal = (sunrise + sunset) / 2;
  const shift = Math.round((noonLocal - 720) / 1440) * 1440;
  sunrise -= shift;
  sunset -= shift;
  return { state: "normal", sunriseMin: sunrise, sunsetMin: sunset, daylightMin: sunset - sunrise };
}

/** Solar clue for the 15th of each month of a reference year. */
export function monthlySolar(
  referenceYear: number,
  latDeg: number,
  lonDeg: number,
  stdOffsetMinutes: number,
): SolarDay[] {
  return Array.from({ length: 12 }, (_, i) => solarDay(referenceYear, i + 1, 15, latDeg, lonDeg, stdOffsetMinutes));
}
