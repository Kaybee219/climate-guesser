import { describe, expect, it } from "vitest";
import { daysInMonth, monthlyNormals, PLAUSIBLE } from "@/lib/climate";
import { formatDistanceKm, haversineKm, isValidLatLon, normalizeLon } from "@/lib/geo";
import { fitPoints, screenToLatLon, zoomAt, panBy } from "@/lib/mapView";
import { selectRounds, type PoolCity } from "@/lib/rounds";
import { MAX_GAME_POINTS, scoreForDistance } from "@/lib/scoring";
import { indexCatalog, searchCities, cityLabel } from "@/lib/search";
import { monthlySolar, solarDay } from "@/lib/solar";
import { cToF, formatClock, formatDuration, formatTemp, kmhToMph } from "@/lib/units";
import dataset from "@/server/data/climate-profiles.json";

describe("distance", () => {
  it("is zero for the same city", () => {
    expect(haversineKm({ lat: 6.455, lon: 3.3841 }, { lat: 6.455, lon: 3.3841 })).toBe(0);
  });
  it("matches a known great-circle distance (London–Tokyo ≈ 9,560 km)", () => {
    const d = haversineKm({ lat: 51.5074, lon: -0.1278 }, { lat: 35.6762, lon: 139.6503 });
    expect(d).toBeGreaterThan(9540);
    expect(d).toBeLessThan(9580);
  });
  it("takes the short way across the antimeridian", () => {
    const d = haversineKm({ lat: -18.14, lon: 178.44 }, { lat: -18.14, lon: -178.0 });
    expect(d).toBeLessThan(400);
  });
  it("antipodes are half the circumference", () => {
    expect(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * 6371, 3);
  });
  it("wraps longitudes", () => {
    expect(normalizeLon(190)).toBe(-170);
    expect(normalizeLon(-190)).toBe(170);
    expect(normalizeLon(540)).toBe(-180);
  });
  it("validates coordinates", () => {
    expect(isValidLatLon({ lat: 0, lon: 0 })).toBe(true);
    expect(isValidLatLon({ lat: 91, lon: 0 })).toBe(false);
    expect(isValidLatLon({ lat: 0, lon: Number.NaN })).toBe(false);
    expect(isValidLatLon({ lat: "1", lon: 0 })).toBe(false);
    expect(isValidLatLon({ lat: Infinity, lon: 0 })).toBe(false);
  });
  it("formats display distance", () => {
    expect(formatDistanceKm(0.4)).toBe("< 1 km");
    expect(formatDistanceKm(13.4)).toBe("13 km");
    expect(formatDistanceKm(1234.5)).toBe("1,230 km");
  });
});

describe("scoring", () => {
  it("gives 5,000 within 25 km", () => {
    expect(scoreForDistance(0)).toBe(5000);
    expect(scoreForDistance(24.999)).toBe(5000);
    expect(scoreForDistance(25)).toBe(5000);
  });
  it("drops to at most 4,999 just beyond 25 km", () => {
    expect(scoreForDistance(25.0001)).toBe(4999);
    expect(scoreForDistance(26)).toBe(4996);
  });
  it("decays exponentially for distant guesses", () => {
    expect(scoreForDistance(1825)).toBe(Math.round(4999 * Math.exp(-1)));
    expect(scoreForDistance(20015)).toBe(0);
  });
  it("is monotonic and bounded", () => {
    let prev = Infinity;
    for (let d = 0; d < 20100; d += 37) {
      const s = scoreForDistance(d);
      expect(s).toBeLessThanOrEqual(prev);
      expect(s).toBeGreaterThanOrEqual(0);
      prev = s;
    }
  });
  it("caps a game at 25,000", () => {
    expect(MAX_GAME_POINTS).toBe(25000);
    expect([0, 1, 2, 3, 4].map(() => scoreForDistance(0)).reduce((a, b) => a + b)).toBe(25000);
  });
  it("rejects invalid distances", () => {
    expect(() => scoreForDistance(-1)).toThrow();
    expect(() => scoreForDistance(Number.NaN)).toThrow();
  });
});

describe("units", () => {
  it("converts temperature and speed", () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(100)).toBe(212);
    expect(cToF(-40)).toBe(-40);
    expect(kmhToMph(1.609344)).toBeCloseTo(1, 10);
    expect(formatTemp(-0.01, "C")).toBe("0.0 °C");
    expect(formatTemp(-5.5, "C")).toBe("−5.5 °C");
    expect(formatTemp(10, "F")).toBe("50.0 °F");
  });
  it("formats clock times across midnight", () => {
    expect(formatClock(6 * 60 + 9)).toBe("06:09");
    expect(formatClock(-30)).toBe("23:30 (−1 day)");
    expect(formatClock(1440 + 15)).toBe("00:15 (+1 day)");
    expect(formatDuration(32)).toBe("32 min");
    expect(formatDuration(713)).toBe("11 h 53 min");
  });
});

describe("monthly normals", () => {
  function days(year: number, month: number) {
    return Array.from(
      { length: daysInMonth(year, month) },
      (_, i) => `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`,
    );
  }
  const allDates = () => {
    const out: string[] = [];
    for (let y = 1991; y <= 2020; y++) for (let m = 1; m <= 12; m++) out.push(...days(y, m));
    return out;
  };

  it("handles month boundaries and leap days", () => {
    expect(daysInMonth(2020, 2)).toBe(29);
    expect(daysInMonth(2019, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2020, 12)).toBe(31);
    const dates = allDates();
    expect(dates.length).toBe(10958);
    // Value = month number, so every normal should equal its month.
    const vals = dates.map((d) => Number(d.slice(5, 7)));
    const r = monthlyNormals(dates, vals, PLAUSIBLE.temperatureC);
    expect(r.means).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(r.validYears.every((n) => n === 30)).toBe(true);
  });

  it("averages month means, not raw days (each year weighted equally)", () => {
    const dates = allDates();
    const vals = dates.map((d) => (d.startsWith("1991-01") ? 31 : 0));
    const r = monthlyNormals(dates, vals, PLAUSIBLE.temperatureC);
    expect(r.means[0]).toBeCloseTo(31 / 30, 10);
  });

  it("excludes month-years below 90% coverage and rejects implausible values", () => {
    const dates = allDates();
    const vals: (number | null)[] = dates.map(() => 10);
    // Knock out 4 of 31 days in Jan 1995 (87% coverage) → excluded.
    ["1995-01-01", "1995-01-02", "1995-01-03", "1995-01-04"].forEach((d) => (vals[dates.indexOf(d)] = null));
    vals[dates.indexOf("1996-03-10")] = 999; // implausible
    vals[dates.indexOf("1996-03-11")] = Number.NaN; // non-finite
    const r = monthlyNormals(dates, vals, PLAUSIBLE.temperatureC);
    expect(r.validYears[0]).toBe(29);
    expect(r.excludedMonthYears).toContain("1995-01");
    expect(r.validYears[2]).toBe(30); // 29/31 = 93.5% still valid
    expect(r.rejectedDailyValues).toBe(6);
    expect(r.means[2]).toBe(10);
  });

  it("drops a calendar month with fewer than 27 valid years", () => {
    const dates = allDates();
    const vals = dates.map((d) => (d.slice(5, 7) === "07" && Number(d.slice(0, 4)) <= 1994 ? null : 5));
    const r = monthlyNormals(dates, vals, PLAUSIBLE.temperatureC);
    expect(r.validYears[6]).toBe(26);
    expect(r.means[6]).toBeNull();
    expect(r.means[5]).toBe(5);
  });

  it("rejects duplicate dates and mismatched lengths", () => {
    expect(() => monthlyNormals(["1991-01-01", "1991-01-01"], [1, 2], PLAUSIBLE.windKmh)).toThrow(/Duplicate/);
    expect(() => monthlyNormals(["1991-01-01"], [1, 2], PLAUSIBLE.windKmh)).toThrow(/length/);
  });
});

describe("solar", () => {
  it("equatorial days are ~12 h all year", () => {
    const s = monthlySolar(2021, 1.3521, 103.8198, 480);
    for (const d of s) {
      expect(d.state).toBe("normal");
      expect(d.daylightMin).toBeGreaterThan(715);
      expect(d.daylightMin).toBeLessThan(735);
    }
  });
  it("reports polar night and midnight sun without clock times", () => {
    const dec = solarDay(2021, 12, 15, 69.6492, 18.9553, 60);
    expect(dec.state).toBe("polar_night");
    expect(dec.sunriseMin).toBeNull();
    expect(dec.daylightMin).toBe(0);
    const jun = solarDay(2021, 6, 15, 69.6492, 18.9553, 60);
    expect(jun.state).toBe("polar_day");
    expect(jun.daylightMin).toBe(1440);
  });
  it("handles fractional offsets (Kathmandu +5:45)", () => {
    const d = solarDay(2021, 3, 15, 27.7172, 85.324, 345);
    // Solar noon ≈ 12:00 + (86.25 − 85.324)·4 min + equation-of-time (~9 min) ≈ 12:13.
    const noon = (d.sunriseMin! + d.sunsetMin!) / 2;
    expect(noon).toBeGreaterThan(720 + 8);
    expect(noon).toBeLessThan(720 + 18);
  });
  it("matches an independent reference (London, 2021-06-15, UTC)", () => {
    // timeanddate.com / NOAA: sunrise 03:43, sunset 20:20 UTC.
    const d = solarDay(2021, 6, 15, 51.5074, -0.1278, 0);
    expect(Math.abs(d.sunriseMin! - (3 * 60 + 43))).toBeLessThan(3);
    expect(Math.abs(d.sunsetMin! - (20 * 60 + 20))).toBeLessThan(3);
  });
  it("keeps far-east cities on the right local date (Suva, UTC+12)", () => {
    const d = solarDay(2021, 1, 15, -18.1416, 178.4419, 720);
    expect(d.sunriseMin!).toBeGreaterThan(5 * 60);
    expect(d.sunsetMin!).toBeLessThan(20 * 60);
    expect(d.daylightMin).toBeCloseTo(d.sunsetMin! - d.sunriseMin!, 6);
  });
  it("southern winter is shorter than southern summer (Cape Town)", () => {
    const s = monthlySolar(2021, -33.9249, 18.4241, 120);
    expect(s[0].daylightMin).toBeGreaterThan(s[6].daylightMin + 180);
  });
});

describe("round selection", () => {
  const pool = dataset.cities as unknown as PoolCity[];
  it("picks five unique cities deterministically from a seed", () => {
    const a = selectRounds(pool, 5, "seed-1");
    const b = selectRounds(pool, 5, "seed-1");
    expect(a).toEqual(b);
    expect(new Set(a.ids).size).toBe(5);
    expect(a.relaxed).toEqual([]);
  });
  it("satisfies the variety rules across many seeds", () => {
    for (let i = 0; i < 300; i++) {
      const { ids, relaxed } = selectRounds(pool, 5, `s${i}`);
      const picked = ids.map((id) => pool.find((c) => c.id === id)!);
      expect(relaxed).toEqual([]);
      expect(new Set(picked.map((c) => c.continent)).size).toBe(5);
      expect(picked.some((c) => c.lat < 0) && picked.some((c) => c.lat > 0)).toBe(true);
      expect(picked.some((c) => Math.abs(c.lat) < 23.44)).toBe(true);
    }
  });
  it("different seeds give different games", () => {
    const sets = new Set(Array.from({ length: 50 }, (_, i) => selectRounds(pool, 5, `x${i}`).ids.join()));
    expect(sets.size).toBeGreaterThan(40);
  });
  it("relaxes rules in order when the pool cannot satisfy them", () => {
    const tiny: PoolCity[] = [
      { id: "a", continent: "Europe", lat: 50 },
      { id: "b", continent: "Europe", lat: 45 },
      { id: "c", continent: "Europe", lat: 60 },
      { id: "d", continent: "Asia", lat: 30 },
      { id: "e", continent: "Asia", lat: 35 },
    ];
    const r = selectRounds(tiny, 5, "t");
    expect(new Set(r.ids).size).toBe(5);
    expect(r.relaxed).toEqual(["zones", "hemispheres", "continents"]);
  });
  it("refuses impossible requests", () => {
    expect(() => selectRounds(pool.slice(0, 3), 5, "x")).toThrow();
    expect(() => selectRounds([pool[0], pool[0], ...pool.slice(1, 5)], 5, "x")).toThrow(/duplicate/i);
  });
});

describe("map projection", () => {
  const size = { w: 800, h: 400 };
  it("inverts screen points to wrapped longitudes", () => {
    const v = { lon: 175, lat: 0, zoom: 1 };
    const right = screenToLatLon(v, size, 790, 200)!;
    expect(right.lon).toBeLessThan(0); // past the antimeridian → western hemisphere
    expect(right.lon).toBeGreaterThanOrEqual(-180);
    const centre = screenToLatLon(v, size, 400, 200)!;
    expect(centre.lon).toBeCloseTo(175, 6);
  });
  it("pans across the antimeridian without breaking", () => {
    let v = { lon: 170, lat: 0, zoom: 2 };
    v = panBy(v, size, -200, 0);
    expect(v.lon).toBeCloseTo(-145, 1); // 200 px at 254.6 px/rad = 45°: 170° → 215° → −145°
  });
  it("zoomAt keeps the anchored point fixed", () => {
    const v = { lon: 0, lat: 0, zoom: 2 };
    const before = screenToLatLon(v, size, 600, 150)!;
    const z = zoomAt(v, size, 2, 600, 150);
    const after = screenToLatLon(z, size, 600, 150)!;
    expect(after.lon).toBeCloseTo(before.lon, 4);
    expect(after.lat).toBeCloseTo(before.lat, 4);
  });
  it("fits both pins across the antimeridian", () => {
    const v = fitPoints({ lat: -18.1, lon: 178.4 }, { lat: -15, lon: -170 }, size);
    expect(Math.abs(v.lon)).toBeGreaterThan(170);
    expect(v.zoom).toBeGreaterThan(2);
  });
});

describe("city search", () => {
  const index = indexCatalog([
    ["Bogotá", "Bogota", "Colombia", 4.6, -74.08, 7_000_000],
    ["Reykjavík", "Capital Region", "Iceland", 64.15, -21.95, 166_000],
    ["Santiago", "Región Metropolitana de Santiago", "Chile", -33.45, -70.67, 5_700_000],
    ["Santiago", "Santiago", "Dominican Republic", 19.45, -70.7, 700_000],
    ["Saint Petersburg", "City of St. Petersburg", "Russia", 59.94, 30.31, 5_000_000],
  ]);
  it("ignores accents and case", () => {
    expect(searchCities(index, "bogota")[0].name).toBe("Bogotá");
    expect(searchCities(index, "REYKJAVIK")[0].name).toBe("Reykjavík");
  });
  it("disambiguates duplicates with region and country, ranked by population", () => {
    const r = searchCities(index, "santiago");
    expect(r.map((c) => c.country)).toEqual(["Chile", "Dominican Republic"]);
    expect(cityLabel(r[1])).toBe("Santiago, Dominican Republic");
    expect(searchCities(index, "santiago dominican")[0].country).toBe("Dominican Republic");
  });
  it("returns nothing for empty or unmatched queries", () => {
    expect(searchCities(index, "   ")).toEqual([]);
    expect(searchCities(index, "zzzz")).toEqual([]);
  });
});
