import { MONTHS_LONG } from "./climate";
import type { ClimateProfile } from "./types";
import { formatClock, formatDuration } from "./units";

/**
 * Reveal notes derived only from the verified profile and manifest.
 * Temperatures and speeds are emitted as tokens, e.g. [[temp:12.3]],
 * [[tempDelta:20.1]] and [[speed:14.2]], so the client can render the
 * player's chosen units. Wording uses "consistent with" because one climate
 * can fit many places.
 */
export function explainProfile(p: ClimateProfile): string[] {
  const notes: string[] = [];
  const t = p.tempC;
  const maxT = Math.max(...t);
  const minT = Math.min(...t);
  const warm = t.indexOf(maxT);
  const cold = t.indexOf(minT);
  const range = maxT - minT;
  const latLabel = `${Math.abs(p.lat).toFixed(1)}°${p.lat >= 0 ? "N" : "S"}`;

  // 1. Seasonality and hemisphere.
  if (range < 4) {
    notes.push(
      `Monthly means stay within [[tempDelta:${range.toFixed(1)}]] all year. A flat curve like this is consistent with the tropics, where the warmest month says little about the hemisphere.`,
    );
  } else {
    const northPeak = warm >= 4 && warm <= 8; // May–Sep
    notes.push(
      `The warmest month is ${MONTHS_LONG[warm]} ([[temp:${maxT.toFixed(1)}]]) and the coldest is ${MONTHS_LONG[cold]} ([[temp:${minT.toFixed(1)}]]). A ${northPeak ? "mid-year" : "December–February"} peak is consistent with the ${northPeak ? "Northern" : "Southern"} Hemisphere; the city is at ${latLabel}.`,
    );
    if (range >= 25) {
      notes.push(
        `An annual swing of [[tempDelta:${range.toFixed(1)}]] is large. Swings this big are consistent with a continental interior far from moderating oceans.`,
      );
    } else if (range <= 10 && p.coastal) {
      notes.push(
        `An annual swing of only [[tempDelta:${range.toFixed(1)}]] at a coastal city is consistent with the moderating effect of the sea.`,
      );
    }
  }

  const freezing = t.filter((v) => v < 0).length;
  if (freezing > 0) {
    notes.push(`${freezing} month${freezing > 1 ? "s" : ""} average below freezing.`);
  }

  // 2. Elevation.
  if (p.elevationM >= 1000) {
    notes.push(
      `The model reference elevation is ${Math.round(p.elevationM).toLocaleString("en-US")} m. Air cools with height, so high cities run cooler than their latitude alone suggests.`,
    );
  }

  // 3. Daylight and latitude.
  const polarNight = p.solar.filter((s) => s.state === "polar_night").length;
  const polarDay = p.solar.filter((s) => s.state === "polar_day").length;
  if (polarNight || polarDay) {
    notes.push(
      `On the 15th of ${polarNight} month${polarNight === 1 ? "" : "s"} the sun never rises, and in ${polarDay} it never sets. Polar night and midnight sun only happen poleward of the polar circles (about 66.6°); the city is at ${latLabel}.`,
    );
  } else {
    const day = p.solar.map((s) => s.daylightMin);
    const swing = Math.max(...day) - Math.min(...day);
    const band =
      swing < 60
        ? "the tropics"
        : swing < 180
          ? "the subtropics"
          : swing < 330
            ? "the mid-latitudes"
            : "high latitudes";
    notes.push(
      `Daylight on the 15th ranges from ${formatDuration(Math.min(...day))} to ${formatDuration(Math.max(...day))}, a seasonal change of ${formatDuration(swing)}. A change this size is consistent with ${band}; the city is at ${latLabel}.`,
    );
    // Solar noon vs. clock noon hints at position within the time zone.
    const noons = p.solar
      .filter((s) => s.sunriseMin !== null && s.sunsetMin !== null)
      .map((s) => ((s.sunriseMin as number) + (s.sunsetMin as number)) / 2);
    const avgNoon = noons.reduce((a, b) => a + b, 0) / noons.length;
    if (Math.abs(avgNoon - 720) >= 25) {
      notes.push(
        `Solar noon averages about ${formatClock(avgNoon)} local standard time, so the sun runs ${avgNoon > 720 ? "late" : "early"} on the clock. That suggests the city sits ${avgNoon > 720 ? "west" : "east"} of its time zone's reference meridian.`,
      );
    }
  }

  // 4. Wind.
  const w = p.windKmh;
  const windy = w.indexOf(Math.max(...w));
  const meanW = w.reduce((a, b) => a + b, 0) / 12;
  notes.push(
    `Wind at 10 m averages [[speed:${meanW.toFixed(1)}]] over the year, peaking in ${MONTHS_LONG[windy]} at [[speed:${w[windy].toFixed(1)}]].`,
  );

  return notes;
}
