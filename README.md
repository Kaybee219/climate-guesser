# Climate Guesser

[![CI](https://github.com/Kaybee219/climate-guesser/actions/workflows/ci.yml/badge.svg)](https://github.com/Kaybee219/climate-guesser/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A map-guessing game played with weather instead of street photos. Each round shows a city's year of
**temperature**, **wind** and **daylight**. Read the clues, drop a pin, and see how close you got. The reveal
explains what the clues were telling you.

**▶ Play it: [climate-guesser.onrender.com](https://climate-guesser.onrender.com)** (free hosting: the first
visit after a quiet spell can take about a minute to wake up).

- **Clue → pin → reveal → score**, five untimed rounds, up to 25,000 points.
- **Real data:** 35 cities on six continents, built from 30 years of ERA5 reanalysis (1991–2020) plus
  calculated sun times, all checked by an automated verification suite.
- **No API keys:** bundled public-domain basemap and city search; gameplay never calls the weather API.
- **Built to be fair:** answers stay on the server until you guess; refreshes, double taps and multiple tabs
  can't score a round twice.

![A round in progress: temperature chart, wind and sun clues, and a pin on the world map](docs/screenshots/round.png)

| The reveal                                                                                | On a phone                                                                         |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Reveal showing the answer, the guess, distance and points](docs/screenshots/reveal.png) | ![Mobile layout with the clue cards and a map button](docs/screenshots/mobile.png) |

## Quick start

Requires Node.js ≥ 22.13 (uses the built-in `node:sqlite`). Node 24 LTS is recommended.

```bash
npm install
cp .env.example .env.local      # optional in development
npm run dev                     # http://localhost:3000
```

The verified dataset and city catalog are committed, so the game runs right away.

## Commands

| Command                                                       | What it does                                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run dev`                                                 | Development server                                                                                  |
| `npm run build` / `npm start`                                 | Production build / server                                                                           |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | Static checks                                                                                       |
| `npm test`                                                    | Unit tests (Vitest): scoring, geo, solar, aggregation, round selection, game state machine          |
| `npm run test:e2e`                                            | Browser tests (Playwright, desktop + mobile) against a production build — run `npm run build` first |
| `npm run data:ingest`                                         | Fetch ERA5 data from Open-Meteo and rebuild climate profiles (cached, resumable)                    |
| `npm run data:catalog`                                        | Rebuild the public city catalog and basemap from Natural Earth                                      |
| `npm run data:verify`                                         | Offline dataset verification (1,700+ checks; runs in CI)                                            |
| `npm run data:verify-solar`                                   | Cross-check sun times against Open-Meteo (needs network)                                            |
| `npm run screenshots`                                         | Recapture the README screenshots from a running server (see the script header)                      |
| `npm run check`                                               | Everything CI runs except browser tests                                                             |

## How it works

- **Next.js 16** (App Router) + **TypeScript** + **Tailwind CSS v4**.
- Climate profiles are pre-computed by `scripts/ingest-climate.ts` and live in `src/server/` behind a
  `server-only` import. The play page is a static shell; clues come from `/api/game` as anonymous arrays.
- Guest sessions use a signed HttpOnly cookie and **SQLite** (`node:sqlite`). Each guess runs in a
  transaction that scores a round at most once.
- The map is ~200 lines of **d3-geo** SVG. Panning rotates the projection, so it wraps cleanly across the
  antimeridian.

More detail: [Product spec](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Data method](docs/DATA.md) · [Operations](docs/OPERATIONS.md) · [Playtest script](docs/PLAYTEST.md)

## Scoring

Great-circle (haversine) distance, Earth radius 6,371 km. Within 25 km: 5,000 points. Beyond:
`round(4999 × e^(−(d − 25) / 1800))`. Skips score 0.

## Accessibility

Targets WCAG 2.2 AA: keyboard path through month selection, city search (ARIA combobox), map (arrow keys to
pan, +/− to zoom, Enter to pin the centre), lock, reveal and summary; visible focus; live-region
announcements; an accessible data table for the chart; text contrast ≥ 6:1; reduced-motion support; and
layouts from 360 px phones to wide desktops.

## Data attribution

- Weather data by [Open-Meteo.com](https://open-meteo.com/), licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contains modified Copernicus Climate Change
  Service information (ERA5). Neither the European Commission nor ECMWF is responsible for any use of this
  information. **Our changes:** daily values were averaged into monthly means per year, then into 1991–2020
  monthly normals with coverage rules (see [docs/DATA.md](docs/DATA.md)).
- Open-Meteo's free hosted API is for **non-commercial use**; see the [terms](https://open-meteo.com/en/terms).
  That's separate from the CC BY 4.0 data licence.
- Map and place names: [Natural Earth](https://www.naturalearthdata.com/) (public domain), basemap via
  [world-atlas](https://github.com/topojson/world-atlas) (ISC).
- Sun times are calculated with NOAA's published solar equations.

Climate Guesser is an independent project inspired by geography guessing games. It is not affiliated with
GeoGuessr.

## Status

- ✅ Lint, types, 51 unit tests, 10 browser tests, dataset verification, production build.
- ⏳ Moderated playtests: pending ([script](docs/PLAYTEST.md)).
- ✅ Deployed on Render's free plan ([docs/OPERATIONS.md](docs/OPERATIONS.md)); Fly.io config also included.

## License

Code: [MIT](LICENSE). Data keeps its own licences (see [Data attribution](#data-attribution)).
