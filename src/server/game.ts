/**
 * Game state machine and persistence.
 *
 *   active ──guess/skip──▶ revealed ──advance──▶ active (next round)
 *                                    └─advance on round 5──▶ complete
 *
 * Every mutating call runs in an IMMEDIATE transaction and is idempotent:
 * repeating a guess for an already-scored round returns the stored result,
 * and repeating an advance for a round already left returns current state.
 *
 * This module never imports the dataset directly; callers inject it so the
 * logic can be unit-tested against an in-memory database.
 */
import { explainProfile } from "@/lib/explain";
import { haversineKm, isValidLatLon } from "@/lib/geo";
import { selectRounds } from "@/lib/rounds";
import { ROUNDS_PER_GAME, scoreForDistance } from "@/lib/scoring";
import type { ClimateProfile, Dataset, PublicGame, RevealPayload, RoundClues } from "@/lib/types";
import { type Db, transaction } from "./db";
import { newId, SESSION_TTL_MS } from "./session";

export const GAME_TTL_MS = 24 * 60 * 60 * 1000;

export class GameError extends Error {
  constructor(
    public code: "no_game" | "expired" | "not_found" | "bad_request" | "conflict",
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

interface GameRow {
  id: string;
  session_id: string;
  seed: string;
  dataset_version: string;
  current_round: number;
  status: "active" | "revealed" | "complete" | "abandoned";
  total_score: number;
  created_at: number;
  updated_at: number;
  expires_at: number;
}

interface RoundRow {
  game_id: string;
  idx: number;
  round_id: string;
  city_id: string;
  guess_lat: number | null;
  guess_lon: number | null;
  skipped: number;
  distance_km: number | null;
  points: number | null;
  submitted_at: number | null;
}

export interface GameContext {
  db: Db;
  dataset: Dataset;
  now?: () => number;
  /** Test hook: force the selection seed. */
  seed?: string;
}

const nowOf = (ctx: GameContext) => (ctx.now ? ctx.now() : Date.now());

function profileOf(ctx: GameContext, id: string): ClimateProfile {
  const p = ctx.dataset.cities.find((c) => c.id === id);
  if (!p) throw new Error(`City ${id} missing from dataset`);
  return p;
}

function cluesFor(ctx: GameContext, p: ClimateProfile): RoundClues {
  return {
    tempC: p.tempC,
    windKmh: p.windKmh,
    solar: p.solar,
    chartDomainC: ctx.dataset.meta.chartDomainC,
  };
}

function revealFor(p: ClimateProfile, r: RoundRow): RevealPayload {
  return {
    city: {
      name: p.name,
      region: p.region,
      country: p.country,
      lat: p.lat,
      lon: p.lon,
      elevationM: p.elevationM,
    },
    guess: r.guess_lat === null || r.guess_lon === null ? null : { lat: r.guess_lat, lon: r.guess_lon },
    skipped: r.skipped === 1,
    distanceKm: r.distance_km,
    points: r.points ?? 0,
    explanation: explainProfile(p),
  };
}

function loadRounds(ctx: GameContext, gameId: string): RoundRow[] {
  return ctx.db.prepare("SELECT * FROM rounds WHERE game_id = ? ORDER BY idx").all(gameId) as unknown as RoundRow[];
}

function toPublic(ctx: GameContext, g: GameRow): PublicGame {
  const rounds = loadRounds(ctx, g.id);
  const cur = rounds[g.current_round];
  const curProfile = profileOf(ctx, cur.city_id);
  const history = rounds
    .filter((r) => r.submitted_at !== null)
    .map((r) => {
      const p = profileOf(ctx, r.city_id);
      return { number: r.idx + 1, clues: cluesFor(ctx, p), reveal: revealFor(p, r) };
    });
  return {
    gameId: g.id,
    status: g.status === "abandoned" ? "complete" : g.status,
    totalRounds: ROUNDS_PER_GAME,
    totalScore: g.total_score,
    expiresAt: new Date(g.expires_at).toISOString(),
    current: {
      roundId: cur.round_id,
      number: cur.idx + 1,
      clues: cluesFor(ctx, curProfile),
      // Only expose the answer once this round has been submitted.
      reveal: cur.submitted_at !== null ? revealFor(curProfile, cur) : null,
    },
    history,
    dataset: {
      label: ctx.dataset.meta.label,
      version: ctx.dataset.meta.datasetVersion,
      fixture: ctx.dataset.meta.fixture,
    },
  };
}

/** Create the session row if needed and refresh its expiry. */
export function touchSession(ctx: GameContext, sessionId: string) {
  const now = nowOf(ctx);
  ctx.db
    .prepare(
      `INSERT INTO sessions (id, created_at, last_seen, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen, expires_at = excluded.expires_at`,
    )
    .run(sessionId, now, now, now + SESSION_TTL_MS);
}

export function startGame(ctx: GameContext, sessionId: string): PublicGame {
  const now = nowOf(ctx);
  return transaction(ctx.db, () => {
    touchSession(ctx, sessionId);
    ctx.db
      .prepare(
        "UPDATE games SET status = 'abandoned', updated_at = ? WHERE session_id = ? AND status IN ('active','revealed')",
      )
      .run(now, sessionId);
    const seed = ctx.seed ?? newId(12);
    const { ids } = selectRounds(ctx.dataset.cities, ROUNDS_PER_GAME, seed);
    const gameId = newId();
    ctx.db
      .prepare(
        `INSERT INTO games (id, session_id, seed, dataset_version, current_round, status, total_score, created_at, updated_at, expires_at)
         VALUES (?, ?, ?, ?, 0, 'active', 0, ?, ?, ?)`,
      )
      .run(gameId, sessionId, seed, ctx.dataset.meta.datasetVersion, now, now, now + GAME_TTL_MS);
    const ins = ctx.db.prepare("INSERT INTO rounds (game_id, idx, round_id, city_id) VALUES (?, ?, ?, ?)");
    ids.forEach((cityId, idx) => ins.run(gameId, idx, newId(), cityId));
    return toPublic(ctx, getGameRow(ctx, gameId)!);
  });
}

function getGameRow(ctx: GameContext, gameId: string): GameRow | undefined {
  return ctx.db.prepare("SELECT * FROM games WHERE id = ?").get(gameId) as unknown as GameRow | undefined;
}

function ownedGame(ctx: GameContext, sessionId: string, gameId: string): GameRow {
  const g = getGameRow(ctx, gameId);
  if (!g || g.session_id !== sessionId || g.status === "abandoned") {
    throw new GameError("not_found", "Game not found", 404);
  }
  if (g.status !== "complete" && g.expires_at <= nowOf(ctx)) {
    throw new GameError("expired", "This game has expired", 410);
  }
  return g;
}

/** Latest game for the session (active, revealed or complete). */
export function currentGame(ctx: GameContext, sessionId: string): PublicGame {
  const g = ctx.db
    .prepare(
      "SELECT * FROM games WHERE session_id = ? AND status != 'abandoned' ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
    .get(sessionId) as unknown as GameRow | undefined;
  if (!g) throw new GameError("no_game", "No game in progress", 404);
  if (g.status !== "complete" && g.expires_at <= nowOf(ctx)) {
    throw new GameError("expired", "This game has expired", 410);
  }
  return toPublic(ctx, g);
}

export type GuessInput = { roundId: string; skip: true } | { roundId: string; lat: number; lon: number };

export function parseGuess(body: unknown): GuessInput {
  if (!body || typeof body !== "object") throw new GameError("bad_request", "Expected a JSON body", 400);
  const b = body as Record<string, unknown>;
  if (typeof b.roundId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(b.roundId)) {
    throw new GameError("bad_request", "Invalid roundId", 400);
  }
  if (b.skip === true) return { roundId: b.roundId, skip: true };
  if (!isValidLatLon({ lat: b.lat, lon: b.lon })) {
    throw new GameError("bad_request", "lat must be in [-90, 90] and lon in [-180, 180]", 400);
  }
  return { roundId: b.roundId, lat: b.lat as number, lon: b.lon as number };
}

export function submitGuess(ctx: GameContext, sessionId: string, gameId: string, input: GuessInput): PublicGame {
  return transaction(ctx.db, () => {
    const g = ownedGame(ctx, sessionId, gameId);
    const round = ctx.db
      .prepare("SELECT * FROM rounds WHERE game_id = ? AND round_id = ?")
      .get(gameId, input.roundId) as unknown as RoundRow | undefined;
    if (!round) throw new GameError("not_found", "Round not found", 404);
    // Idempotent: a repeated or late submission returns the stored result.
    if (round.submitted_at !== null) return toPublic(ctx, g);
    if (round.idx !== g.current_round || g.status !== "active") {
      throw new GameError("conflict", "This round is not open for guesses", 409);
    }
    const now = nowOf(ctx);
    let distance: number | null = null;
    let points = 0;
    let lat: number | null = null;
    let lon: number | null = null;
    if (!("skip" in input)) {
      const p = profileOf(ctx, round.city_id);
      distance = haversineKm({ lat: input.lat, lon: input.lon }, { lat: p.lat, lon: p.lon });
      points = scoreForDistance(distance);
      lat = input.lat;
      lon = input.lon;
    }
    const res = ctx.db
      .prepare(
        `UPDATE rounds SET guess_lat = ?, guess_lon = ?, skipped = ?, distance_km = ?, points = ?, submitted_at = ?
         WHERE round_id = ? AND submitted_at IS NULL`,
      )
      .run(lat, lon, "skip" in input ? 1 : 0, distance, points, now, input.roundId);
    if (res.changes !== 1) return toPublic(ctx, ownedGame(ctx, sessionId, gameId));
    ctx.db
      .prepare(
        "UPDATE games SET status = 'revealed', total_score = total_score + ?, updated_at = ?, expires_at = ? WHERE id = ? AND status = 'active'",
      )
      .run(points, now, now + GAME_TTL_MS, gameId);
    return toPublic(ctx, getGameRow(ctx, gameId)!);
  });
}

export function advanceGame(ctx: GameContext, sessionId: string, gameId: string, roundId: unknown): PublicGame {
  if (typeof roundId !== "string") throw new GameError("bad_request", "Invalid roundId", 400);
  return transaction(ctx.db, () => {
    const g = ownedGame(ctx, sessionId, gameId);
    const round = ctx.db.prepare("SELECT idx FROM rounds WHERE game_id = ? AND round_id = ?").get(gameId, roundId) as
      { idx: number } | undefined;
    if (!round) throw new GameError("not_found", "Round not found", 404);
    // Already moved past this round (double tap, retry, other tab).
    if (round.idx < g.current_round || g.status === "complete") return toPublic(ctx, g);
    if (g.status !== "revealed") throw new GameError("conflict", "Submit a guess before advancing", 409);
    const now = nowOf(ctx);
    if (g.current_round + 1 >= ROUNDS_PER_GAME) {
      ctx.db.prepare("UPDATE games SET status = 'complete', updated_at = ? WHERE id = ?").run(now, gameId);
    } else {
      ctx.db
        .prepare(
          "UPDATE games SET status = 'active', current_round = current_round + 1, updated_at = ?, expires_at = ? WHERE id = ?",
        )
        .run(now, now + GAME_TTL_MS, gameId);
    }
    return toPublic(ctx, getGameRow(ctx, gameId)!);
  });
}

/** Delete expired sessions and stale games. Safe to call opportunistically. */
export function pruneExpired(ctx: GameContext) {
  const now = nowOf(ctx);
  ctx.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  ctx.db.prepare("DELETE FROM games WHERE status = 'abandoned' AND updated_at <= ?").run(now - GAME_TTL_MS);
}
