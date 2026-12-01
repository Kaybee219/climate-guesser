import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS games (
  id              TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seed            TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  current_round   INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL CHECK (status IN ('active','revealed','complete','abandoned')),
  total_score     INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  expires_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS games_by_session ON games(session_id, created_at DESC);
CREATE TABLE IF NOT EXISTS rounds (
  game_id      TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  idx          INTEGER NOT NULL,
  round_id     TEXT NOT NULL UNIQUE,
  city_id      TEXT NOT NULL,
  guess_lat    REAL,
  guess_lon    REAL,
  skipped      INTEGER NOT NULL DEFAULT 0,
  distance_km  REAL,
  points       INTEGER,
  submitted_at INTEGER,
  PRIMARY KEY (game_id, idx)
);
`;

export type Db = DatabaseSync;

export function openDb(file: string): Db {
  if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
  db.exec(SCHEMA);
  return db;
}

const globalForDb = globalThis as unknown as { __climateDb?: Db };

/** Process-wide connection (survives dev hot reloads). */
export function getDb(): Db {
  if (!globalForDb.__climateDb) {
    globalForDb.__climateDb = openDb(process.env.DATABASE_PATH || "./.data/climate-guesser.db");
  }
  return globalForDb.__climateDb;
}

/** Run fn inside an IMMEDIATE transaction so concurrent writers serialize. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
