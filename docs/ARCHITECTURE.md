# Architecture

```
            build time                                   run time
 ┌─────────────────────────────┐        ┌──────────────────────────────────────────┐
 │ scripts/ingest-climate.ts   │        │ Next.js (App Router, Node runtime)       │
 │  Open-Meteo ERA5 → normals  │──JSON─▶│  src/server/data/climate-profiles.json   │
 │  NOAA solar → sun times     │        │  (server-only import, never in public/)  │
 │ scripts/build-catalog.ts    │        │                                          │
 │  Natural Earth → public/data│──────▶ │  /api/game*  ── game.ts ── SQLite        │
 └─────────────────────────────┘        │  /play  (static shell, client fetches)   │
                                        └──────────────────────────────────────────┘
```

## Key decisions

| Decision                                                                     | Why                                                                                                                                                                                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Next.js 16 App Router + TypeScript + Tailwind v4**                         | One deployable for UI and API; route handlers for the game API.                                                                                                                                   |
| **Pre-computed climate profiles** bundled server-side                        | Gameplay never calls the weather API; reproducible and versioned.                                                                                                                                 |
| **Answer data only in `src/server/`**, imported via `server-only`            | The bundler errors if a client component imports it. `/play` is a static shell; clues arrive from the API.                                                                                        |
| **Opaque IDs** (random game and round IDs)                                   | Pre-submit payloads contain clues only — no city ID, name, coordinates or time zone.                                                                                                              |
| **SQLite via built-in `node:sqlite`**                                        | No native module to compile; one file; works on any single-instance host with a volume.                                                                                                           |
| **Signed guest cookie** (`cg_sid`, HMAC-SHA256)                              | HttpOnly, SameSite=Lax, Secure in production. Ownership checked on every action.                                                                                                                  |
| **d3-geo + hand-rolled SVG map**                                             | ~20 kB, no tiles, no API keys. Horizontal pan _rotates_ an equirectangular projection, so the map wraps seamlessly across the antimeridian and every click inverts to a longitude in [−180, 180). |
| **Natural Earth 1:110m countries** (world-atlas TopoJSON) + **1:10m places** | Public domain, bundled, lazy-loaded only on the round screen.                                                                                                                                     |

## Modules

Pure (unit-tested, no I/O): `src/lib/geo.ts`, `scoring.ts`, `units.ts`, `solar.ts`, `climate.ts`,
`rounds.ts`, `explain.ts`, `mapView.ts`, `search.ts`.

Server: `src/server/db.ts` (schema, transactions), `session.ts` (cookie signing), `game.ts` (state machine;
dataset injected for tests), `dataset.ts` (server-only data access), `http.ts` (route helpers).

## Game state machine

```
active ──guess/skip──▶ revealed ──advance──▶ active (round n+1)
                                └─advance at round 5──▶ complete
start (again) ──▶ previous unfinished game → abandoned
```

- Every mutation runs in `BEGIN IMMEDIATE`. The guess `UPDATE … WHERE submitted_at IS NULL` either scores the
  round once or returns the stored result (idempotent). Advancing a round already left returns current state.
- Games expire 24 h after the last move; sessions after 30 days. Expired rows are pruned hourly.
- Inputs are validated: JSON content type, finite lat/lon within bounds, round ID format, ownership and state.

## API

| Method | Path                        | Purpose                                                              |
| ------ | --------------------------- | -------------------------------------------------------------------- |
| `GET`  | `/api/game`                 | Read/resume the latest game for this session (404 none, 410 expired) |
| `POST` | `/api/game`                 | Start a new game (sets cookie)                                       |
| `POST` | `/api/game/:gameId/guess`   | `{roundId, lat, lon}` or `{roundId, skip: true}`                     |
| `POST` | `/api/game/:gameId/advance` | `{roundId}`                                                          |
| `GET`  | `/api/health`               | DB + dataset readiness (no user data)                                |

## Performance

- Home page loads no map, chart or city index; it only makes one small resume check.
- Basemap (108 kB raw) and city index (432 kB raw, ~120 kB gzip) load on the round screen, on demand.
- Map redraws one combined SVG path per layer; pointer moves only update a local view state.

## Leak checks

`tests/e2e/game.spec.ts` fetches the rendered HTML, every loaded JS chunk and the pre-submit API response
and asserts that no private manifest fields or answer time zones appear, and that the profile file is not
served. `npm run data:verify` asserts `public/` contains no profile fields.
