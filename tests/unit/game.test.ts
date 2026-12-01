import { beforeEach, describe, expect, it } from "vitest";
import type { Dataset } from "@/lib/types";
import data from "@/server/data/climate-profiles.json";
import { openDb } from "@/server/db";
import {
  advanceGame,
  currentGame,
  GAME_TTL_MS,
  type GameContext,
  GameError,
  parseGuess,
  startGame,
  submitGuess,
} from "@/server/game";
import { signSessionId, verifySessionCookie } from "@/server/session";

const dataset = data as unknown as Dataset;

function ctx(now = { t: 1_800_000_000_000 }): GameContext & { clock: { t: number } } {
  return { db: openDb(":memory:"), dataset, now: () => now.t, seed: "fixed", clock: now };
}

/** Answer coordinates come from the dataset, never from the public payload. */
function answerFor(c: GameContext, sid: string) {
  const row = c.db
    .prepare(
      "SELECT r.city_id FROM rounds r JOIN games g ON g.id = r.game_id WHERE g.session_id = ? AND g.status IN ('active','revealed') AND r.idx = g.current_round",
    )
    .get(sid) as { city_id: string };
  return dataset.cities.find((x) => x.id === row.city_id)!;
}

const expectCode = (fn: () => unknown, code: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(GameError);
    expect((e as GameError).code).toBe(code);
    return;
  }
  throw new Error(`expected GameError ${code}`);
};

describe("game service", () => {
  let c: ReturnType<typeof ctx>;
  const sid = "session-aaaaaaaaaaaaaaaa";
  beforeEach(() => {
    c = ctx();
  });

  it("serves only clues before a guess", () => {
    const g = startGame(c, sid);
    expect(g.status).toBe("active");
    expect(g.current.number).toBe(1);
    expect(g.current.reveal).toBeNull();
    expect(g.history).toEqual([]);
    const json = JSON.stringify(g);
    for (const city of dataset.cities) {
      expect(json).not.toContain(`"${city.id}"`);
      expect(json).not.toContain(city.name);
    }
    expect(json).not.toMatch(/"(lat|lon|name|country|timeZone|stdOffsetMinutes)"/);
  });

  it("uses the deterministic seed for round order", () => {
    const a = startGame(c, sid);
    const c2 = ctx();
    startGame(c2, sid);
    expect(answerFor(c, sid).id).toBe(answerFor(c2, sid).id);
    expect(a.current.clues.tempC).toEqual(answerFor(c, sid).tempC);
  });

  it("plays five rounds to a 25,000 maximum and completes", () => {
    let g = startGame(c, sid);
    for (let i = 0; i < 5; i++) {
      const ans = answerFor(c, sid);
      g = submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, lat: ans.lat, lon: ans.lon });
      expect(g.status).toBe("revealed");
      expect(g.current.reveal!.points).toBe(5000);
      expect(g.current.reveal!.city.name).toBe(ans.name);
      g = advanceGame(c, sid, g.gameId, g.current.roundId);
    }
    expect(g.status).toBe("complete");
    expect(g.totalScore).toBe(25000);
    expect(g.history).toHaveLength(5);
    expect(new Set(g.history.map((h) => h.reveal.city.name)).size).toBe(5);
  });

  it("is idempotent under double submission", () => {
    const g = startGame(c, sid);
    const ans = answerFor(c, sid);
    const first = submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, lat: ans.lat, lon: ans.lon });
    const second = submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, lat: 0, lon: 0 });
    expect(second.totalScore).toBe(first.totalScore);
    expect(second.current.reveal!.points).toBe(5000);
    expect(second.current.reveal!.guess).toEqual({ lat: ans.lat, lon: ans.lon });
  });

  it("is idempotent under double advance", () => {
    let g = startGame(c, sid);
    g = submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, skip: true });
    const r1 = g.current.roundId;
    const a = advanceGame(c, sid, g.gameId, r1);
    const b = advanceGame(c, sid, g.gameId, r1);
    expect(a.current.number).toBe(2);
    expect(b.current.number).toBe(2);
    expect(b.current.roundId).toBe(a.current.roundId);
  });

  it("scores a skip as zero and reveals the answer", () => {
    const g = startGame(c, sid);
    const s = submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, skip: true });
    expect(s.current.reveal!.skipped).toBe(true);
    expect(s.current.reveal!.points).toBe(0);
    expect(s.current.reveal!.distanceKm).toBeNull();
    expect(s.current.reveal!.guess).toBeNull();
  });

  it("rejects advancing before guessing and guessing a future round", () => {
    const g = startGame(c, sid);
    expectCode(() => advanceGame(c, sid, g.gameId, g.current.roundId), "conflict");
    const future = c.db.prepare("SELECT round_id FROM rounds WHERE game_id = ? AND idx = 3").get(g.gameId) as {
      round_id: string;
    };
    expectCode(() => submitGuess(c, sid, g.gameId, { roundId: future.round_id, lat: 0, lon: 0 }), "conflict");
  });

  it("resumes after a refresh, before and after submission", () => {
    const g = startGame(c, sid);
    expect(currentGame(c, sid).current.roundId).toBe(g.current.roundId);
    submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, skip: true });
    const resumed = currentGame(c, sid);
    expect(resumed.status).toBe("revealed");
    expect(resumed.current.reveal).not.toBeNull();
  });

  it("enforces ownership", () => {
    const g = startGame(c, sid);
    expectCode(
      () => submitGuess(c, "other-session-bbbbbbbbbbbb", g.gameId, { roundId: g.current.roundId, skip: true }),
      "not_found",
    );
    expectCode(() => currentGame(c, "other-session-bbbbbbbbbbbb"), "no_game");
  });

  it("expires idle games", () => {
    const g = startGame(c, sid);
    c.clock.t += GAME_TTL_MS + 1;
    expectCode(() => currentGame(c, sid), "expired");
    expectCode(() => submitGuess(c, sid, g.gameId, { roundId: g.current.roundId, skip: true }), "expired");
  });

  it("abandons the old game when playing again", () => {
    const g1 = startGame(c, sid);
    const g2 = startGame(c, sid);
    expect(g2.gameId).not.toBe(g1.gameId);
    expect(currentGame(c, sid).gameId).toBe(g2.gameId);
    expectCode(() => submitGuess(c, sid, g1.gameId, { roundId: g1.current.roundId, skip: true }), "not_found");
  });

  it("validates guess payloads", () => {
    expectCode(() => parseGuess(null), "bad_request");
    expectCode(() => parseGuess({ roundId: "short" }), "bad_request");
    expectCode(() => parseGuess({ roundId: "abcdefghij", lat: 95, lon: 0 }), "bad_request");
    expectCode(() => parseGuess({ roundId: "abcdefghij", lat: 0, lon: 181 }), "bad_request");
    expectCode(() => parseGuess({ roundId: "abcdefghij", lat: "1", lon: 0 }), "bad_request");
    expect(parseGuess({ roundId: "abcdefghij", skip: true })).toEqual({ roundId: "abcdefghij", skip: true });
  });
});

describe("session cookie", () => {
  it("round-trips and rejects tampering", () => {
    const v = signSessionId("abcdefghijklmnopqrstuv", "secret-secret-secret");
    expect(verifySessionCookie(v, "secret-secret-secret")).toBe("abcdefghijklmnopqrstuv");
    expect(verifySessionCookie(v, "another-secret-value")).toBeNull();
    expect(verifySessionCookie(v.replace("abc", "abd"), "secret-secret-secret")).toBeNull();
    expect(verifySessionCookie(undefined)).toBeNull();
    expect(verifySessionCookie("nodot")).toBeNull();
  });
});
