import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sources and method" };

export default function About() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-10 leading-relaxed">
      <Link href="/" className="text-sm underline">
        ← Home
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Sources and method</h1>

      <h2 className="mt-8 text-xl font-bold">Climate clues</h2>
      <p className="mt-2">
        Temperature and wind clues are <strong>1991–2020 reanalysis averages</strong>, not weather-station normals. They
        come from the{" "}
        <a className="underline" href="https://open-meteo.com/en/docs/historical-weather-api">
          Open-Meteo Historical Weather API
        </a>{" "}
        using the ECMWF <strong>ERA5</strong> reanalysis (<code>models=era5</code>, about 0.25° grid). Variables: daily
        mean air temperature at 2 m (<code>temperature_2m_mean</code>) and daily mean wind speed at 10 m (
        <code>wind_speed_10m_mean</code>), with daily values taken over local days in each city&apos;s time zone.
      </p>
      <p className="mt-2">
        Our aggregation: we drop missing or implausible daily values, then average each month of each year. A month
        counts only with at least 90% of its days present. Each calendar month&apos;s value is the mean of those monthly
        means, and is published only if at least 27 of the 30 years qualify. Reanalysis cells cover tens of kilometres,
        so values can differ from a single station in the city.
      </p>
      <p className="mt-2">
        Weather data by{" "}
        <a className="underline" href="https://open-meteo.com/">
          Open-Meteo.com
        </a>
        , licensed{" "}
        <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0
        </a>
        . Contains modified Copernicus Climate Change Service information (ERA5, Hersbach et al., 2018). Neither the
        European Commission nor ECMWF is responsible for any use of this information. Open-Meteo&apos;s free hosted API
        is for non-commercial use; see the{" "}
        <a className="underline" href="https://open-meteo.com/en/terms">
          Open-Meteo terms
        </a>
        . The game ships pre-computed profiles and never calls the weather API while you play.
      </p>

      <h2 className="mt-8 text-xl font-bold">Sunrise and sunset</h2>
      <p className="mt-2">
        Sun times are calculated, not measured, for the <strong>15th of each month</strong> of 2021 using the{" "}
        <a className="underline" href="https://gml.noaa.gov/grad/solcalc/calcdetails.html">
          NOAA Solar Calculator equations
        </a>{" "}
        with the standard 90.833° zenith. Times are in <strong>local standard time</strong>: the city&apos;s fixed
        standard UTC offset with no daylight-saving shift. Where the sun doesn&apos;t rise or set on that date, the game
        says so (polar night or midnight sun) rather than showing a clock time.
      </p>

      <h2 className="mt-8 text-xl font-bold">Map and city search</h2>
      <p className="mt-2">
        The basemap (1:110m countries) and the searchable city list (1:10m populated places) are from{" "}
        <a className="underline" href="https://www.naturalearthdata.com/">
          Natural Earth
        </a>
        , which is in the{" "}
        <a className="underline" href="https://www.naturalearthdata.com/about/terms-of-use/">
          public domain
        </a>
        . The basemap is packaged by the <code>world-atlas</code> project (ISC). Both are bundled with the app, so no
        map tiles or geocoding services are contacted. The search list is much larger than the set of possible answers
        and doesn&apos;t mark which cities can appear.
      </p>

      <h2 className="mt-8 text-xl font-bold">Scoring</h2>
      <p className="mt-2">
        Distance is the great-circle (haversine) distance on a sphere with radius 6,371 km. A guess within 25 km scores
        5,000 points. Beyond that, points are <code>round(4999 × e^(−(d − 25) / 1800))</code>. Skipping scores 0. Five
        rounds give a maximum of 25,000 points.
      </p>
      <p className="mt-6 text-sm text-ink-soft">
        Climate Guesser is an independent project inspired by geography guessing games. It is not affiliated with
        GeoGuessr.
      </p>
    </main>
  );
}
