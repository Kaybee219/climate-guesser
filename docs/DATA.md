# Data: sources, method and verification

Dataset version **2026.11.1**, label **"1991–2020 reanalysis averages"**, 35 cities on six continents.

## Sources and licences

| Data                                             | Source                                                                                                                                                                                                  | Licence / terms                                                                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily mean 2 m temperature, daily mean 10 m wind | [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api), `models=era5` (ECMWF ERA5, ~0.25°)                                                                          | Data **CC BY 4.0** (Open-Meteo; contains modified Copernicus Climate Change Service information). The free hosted API is **non-commercial only** ([terms](https://open-meteo.com/en/terms)) — a separate question from the data licence. |
| Sunrise / sunset                                 | Calculated with the [NOAA Solar Calculator equations](https://gml.noaa.gov/grad/solcalc/calcdetails.html) and the hour-angle method in [solareqns.PDF](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) | Our code                                                                                                                                                                                                                                 |
| Basemap                                          | Natural Earth 1:110m admin-0 countries via `world-atlas`                                                                                                                                                | Public domain (packaging ISC)                                                                                                                                                                                                            |
| Searchable cities                                | Natural Earth 1:10m populated places (simple)                                                                                                                                                           | Public domain                                                                                                                                                                                                                            |

## Ingestion (`npm run data:ingest`)

- Request per city: `daily=temperature_2m_mean,wind_speed_10m_mean`, `models=era5`,
  `timezone=<IANA zone>`, `temperature_unit=celsius`, `wind_speed_unit=kmh`. Both variable IDs were
  verified against the live API (an invalid ID returns an error).
- **Batches:** three decades per city (1991–2000, 2001–2010, 2011–2020). Each costs ~52 of Open-Meteo's
  600/minute weighted call budget; the script reads `X-RateLimit-*` headers, pauses when the budget runs low,
  and waits on HTTP 429.
- **Cache:** raw responses go to `data/raw/open-meteo/<city>/<start>_<end>.json` with URL and retrieval time.
  Reruns resume from the cache; `--offline` rebuilds from cache only.
- **Local day:** daily values are aggregated by Open-Meteo over local civil days in the city's IANA time zone.
- **Elevation:** no `elevation` parameter is sent, so Open-Meteo applies its default downscaling to its 90 m
  DEM height at the coordinates. That elevation and the ERA5 grid-cell centre are stored per city.
- **Credentials:** an optional `OPEN_METEO_API_KEY` env var is appended at request time and stripped from
  every URL written to disk.

## Aggregation (`src/lib/climate.ts`)

1. Reject null, non-finite and implausible daily values (temperature −70…50 °C, wind 0…150 km/h).
2. Average valid days in each month of each year. A month-year counts only with **≥90% daily coverage**.
3. Average the qualifying month-year means for each calendar month (each year weighted equally). Publish the
   month only with **≥27 of 30 valid years**; otherwise exclude the city.
4. Coverage (valid years per month, excluded month-years, rejected values) is stored in each profile.

## Sun times (`src/lib/solar.ts`)

- 15th of each month of reference year **2021**, standard zenith **90.833°**, three-step refinement at the
  event time.
- Converted with the city's fixed **standard UTC offset** for 2021 (no DST), including fractional offsets
  (Mumbai +5:30, Adelaide +9:30, Kathmandu +5:45). Times are minutes from local midnight, so events past
  midnight are kept date-aware; daylight is sunset − sunrise.
- **Polar day / polar night** are explicit states with no clock times (Tromsø in June/July and December).
- The simpler Fourier fit in `solareqns.PDF` was tried first and rejected: its declination drifts up to ~0.4°
  near the equinoxes, which moved sunrise by 5–13 min at 64–70°N.

## Verification

`npm run data:verify` (offline, runs in CI) — 1,715 checks on the current dataset:

- schema, finite values, coordinates, ERA5 cell within 40 km of the city;
- ≥30 cities, 6 continents, both hemispheres, an equatorial, a high-latitude and a fractional-offset city;
- standard offsets equal the IANA database's (min of Jan/Jul 2021 offsets);
- ≥27 valid years for every month and variable; plausible monthly ranges;
- warmest month falls in the local summer for every extratropical city;
- polar states only above 65°, never with clock times; solar noon within 2.5 h of 12:00; equatorial daylight
  varies < 40 min;
- January/July spot checks for 10 cities against approximate 1991–2020 national met service normals,
  ±4 °C (ERA5 grid cells differ from single stations — e.g. Lima August is 2.3 °C off, flagged as a warning);
- every answer city is findable in the public catalog; no profile fields appear in `public/`.

`npm run data:verify-solar` (network) compares 234 sunrise/sunset events across 10 cities (both hemispheres,
equatorial, high-latitude, fractional offsets, near the antimeridian) with Open-Meteo's independently computed
daily sun times for the same dates in UTC. **Last run: worst difference 2.4 min** (tolerance 3 min); the
polar states agree.

## Adding a city

1. Add an entry to `data/answers.manifest.json` (stable kebab-case `id`, name, country, ISO code, region,
   continent, city-centre lat/lon, IANA zone, standard offset in minutes, coastal flag).
2. `npm run data:ingest` (fetches only the new city's batches), then bump `DATASET_VERSION` in
   `scripts/ingest-climate.ts` and re-run with `--offline`.
3. `npm run data:verify` — fix any failures (offset, coverage, catalog match).
4. Commit the manifest and `src/server/data/climate-profiles.json` together.

## Tracing a bad clue

Reports of a wrong clue are data issues. For city `X`:

1. Find its profile in `src/server/data/climate-profiles.json` — `gridLat/gridLon`, `elevationM` and
   `coverage` explain most surprises (coastal cells, downscaled elevation).
2. The source URL and retrieval time for each batch are in `data/raw/open-meteo/X/*.json` (or reproduce with
   `npm run data:ingest -- --city=X`, which prints the profile without writing the dataset).
3. Fix the manifest (coordinates, zone, offset), regenerate, verify, bump the dataset version.

## Development fixtures

If the API is unreachable, a fixture dataset may be generated with `"fixture": true` in its metadata. The app
shows a banner and the server **refuses to load fixtures in production** unless `ALLOW_FIXTURES=true`. The
current dataset is real ERA5 data (`fixture: false`); no data checks were blocked.
