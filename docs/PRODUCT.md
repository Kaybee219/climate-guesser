# Product spec — Climate Guesser v1

## Goal

Players identify an unknown city from three climate clues, using the clue → pin → reveal → score loop of
map-guessing games. The reveal teaches what the clues meant, so players improve over time.

**Success:** a new player finishes a full game without help and can explain at least one climate clue after a
reveal.

## Clues

| Clue                                           | Source              | Basis                                            |
| ---------------------------------------------- | ------------------- | ------------------------------------------------ |
| Monthly mean temperature, Jan–Dec (main chart) | ERA5 via Open-Meteo | 1991–2020 reanalysis averages, 2 m               |
| Monthly mean wind speed                        | ERA5 via Open-Meteo | 1991–2020 reanalysis averages, 10 m              |
| Sunrise, sunset, daylight                      | Calculated (NOAA)   | 15th of each month, local standard time (no DST) |

## Game flow

1. **Home** → "Play World" (one click) → Round 1 clues.
2. **Round:** study the chart; pick months (Jan default, quick Jan/Jul); read wind and sun cards.
3. **Guess:** click/tap the map or search a city. The pin can be moved or cleared. "Lock guess" is enabled once a
   pin exists. "Skip round" asks for confirmation.
4. **Reveal:** answer city and country, both pins (different shapes and labels), great-circle line, distance,
   points, and data-based notes ("consistent with…"). Clues stay on screen.
5. **Next round** ×5 → **Summary:** total, per-round table, expandable round review, spoiler-free copyable
   score, "Play again".

States: loading, no game, expired game (24 h idle), load error with retry, transient submit error (pin kept).

## Rules

- **World** mode: untimed, solo, 5 distinct cities per game.
- **Distance:** haversine on a sphere with R = 6,371 km. Full precision for scoring; display rounded (whole km
  under 100 km, nearest 10 km above).
- **Points:** 5,000 within 25 km; otherwise `round(4999 · e^(−(d − 25)/1800))`, bounded 0–4,999. Skip = 0.
  Max game = 25,000.
- **Ambiguity:** climate can match several places. Proximity is what scores; the answer is the city the data
  came from. Reveal copy says "consistent with", never "proves".
- **Round selection** (`src/lib/rounds.ts`): seeded, distinct cities. Variety rules in priority order:
  1. five different continents, 2. both hemispheres, 3. at least one tropical and one city at ≥40°. If the
     pool can't satisfy them after 200 seeded attempts, the weakest rule is dropped and selection retries
     (zones → hemispheres → continents → any distinct five). The chosen order is stored per game.

## v1 scope

In: one mode, guest sessions, resume, units (°C/°F, km/h/mph), desktop + mobile, WCAG 2.2 AA target.
Out: accounts, multiplayer, public leaderboards, daily challenges, timers.

## Acceptance criteria

- [x] First clue reachable from home in one click.
- [x] All three clue types visible each round; month selection updates both cards.
- [x] Pin by map click/tap or by city search; drags never drop a pin.
- [x] Lock disabled without a pin; skip requires confirmation and scores 0.
- [x] Reveal fits both pins, including across the antimeridian.
- [x] Refresh before and after a guess resumes the same state; double submissions score once.
- [x] No answer data in pre-submit HTML, JS or API responses.
- [x] ≥30 verified cities on six continents; attribution in app and README.
- [x] Works at 360 px wide and on desktop; keyboard-only path through search, lock, reveal and summary.
- [ ] Moderated playtests (see `PLAYTEST.md`) — **pending**.
