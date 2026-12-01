# Operations: deploy, configure, roll back

## Runtime configuration

| Variable             | Required       | Default                      | Notes                                                              |
| -------------------- | -------------- | ---------------------------- | ------------------------------------------------------------------ |
| `SESSION_SECRET`     | **yes (prod)** | dev-only value               | ≥16 chars; signs the guest cookie. Rotating it signs everyone out. |
| `DATABASE_PATH`      | no             | `./.data/climate-guesser.db` | Put it on a persistent volume.                                     |
| `COOKIE_SECURE`      | no             | `true` in prod               | Set `false` only for local HTTP smoke tests.                       |
| `ALLOW_FIXTURES`     | no             | unset                        | Never set in production.                                           |
| `OPEN_METEO_API_KEY` | no             | unset                        | Ingestion only; never needed at runtime.                           |

## Session storage

SQLite (`node:sqlite`, WAL mode) holds sessions, games and rounds. It suits **one instance with a persistent
volume**. To scale out or use a serverless host, move `src/server/db.ts` to a managed database
(e.g. Postgres/Turso); `game.ts` uses only `prepare/get/all/run` and explicit transactions.

The app logs no answers, guesses or request bodies. Errors log only the error message.

## Deploy: Render (free, used for the live demo)

Live at <https://climate-guesser.onrender.com>.

`render.yaml` is a Render Blueprint. In the Render dashboard choose **New → Blueprint**, give it this
repository and apply. Render builds the `Dockerfile` and generates `SESSION_SECRET`.

The live demo was created from the public repository URL, so pushes don't redeploy it automatically. Either
click **Manual Deploy → Deploy latest commit** on the service in Render, or connect GitHub to Render
(Account settings → Git providers) to turn on auto-deploy.

Trade-offs of the free plan: the service sleeps after ~15 minutes idle (the first request takes about a
minute to wake it), and there is no persistent disk, so SQLite lives in `/tmp` and unfinished games are lost
on restart. Use Fly.io (below) or a paid Render disk if that matters.

## Deploy: Fly.io (single machine + volume)

A `Dockerfile` and `fly.toml` are included.

```bash
fly launch --no-deploy          # accept the existing fly.toml, pick an app name and region
fly volumes create data --size 1
fly secrets set SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
fly deploy
curl https://<app>.fly.dev/api/health
```

Keep `min_machines_running = 1` and a single machine: SQLite lives on that machine's volume.

Remember that Open-Meteo's free API terms are non-commercial; the shipped data itself is CC BY 4.0 with attribution in-app.

## Health check

`GET /api/health` → `{"ok":true,"dataset":"2026.11.1","cities":35,"fixture":false}`; 503 if the database
is unreachable. Used by the Fly health check.

## Rollback

- **App:** `fly releases` then `fly deploy --image <previous image>`; or revert the commit and redeploy.
- **Dataset:** the profile file is versioned (`meta.datasetVersion`) and committed. Tag each known-good
  dataset in git (e.g. `git tag dataset-2026.11.1`). To roll back:

  ```bash
  git checkout dataset-2026.11.1 -- src/server/data/climate-profiles.json
  npm run data:verify
  ```

  Then redeploy. Games in progress keep their stored city IDs; if a rollback removes a city, those games fail
  to load and players start a new game.

- **Database:** schema is created idempotently on boot (`CREATE TABLE IF NOT EXISTS`). Back up the volume
  before schema changes.

## CI

`.github/workflows/ci.yml` runs format check, lint, typecheck, unit tests, dataset verification, production
build and Playwright browser tests on every push and pull request.
