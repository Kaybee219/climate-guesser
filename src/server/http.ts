import "server-only";
import { cookies } from "next/headers";
import { getDataset } from "./dataset";
import { getDb } from "./db";
import { type GameContext, GameError, pruneExpired } from "./game";
import { cookieOptions, newId, SESSION_COOKIE, signSessionId, verifySessionCookie } from "./session";

let lastPrune = 0;

export function gameContext(): GameContext {
  const ctx: GameContext = { db: getDb(), dataset: getDataset() };
  if (Date.now() - lastPrune > 60 * 60 * 1000) {
    lastPrune = Date.now();
    pruneExpired(ctx);
  }
  return ctx;
}

/** Existing session ID from the signed cookie, or null. */
export async function readSession(): Promise<string | null> {
  const jar = await cookies();
  return verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
}

/** Existing session, or a new one with the cookie set on the response. */
export async function ensureSession(): Promise<string> {
  const jar = await cookies();
  const existing = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  const id = existing ?? newId(18);
  // Refresh the sliding expiry on every write.
  jar.set(SESSION_COOKIE, signSessionId(id), cookieOptions());
  return id;
}

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: NO_STORE });
}

export function errorResponse(e: unknown) {
  if (e instanceof GameError) return json({ error: e.code, message: e.message }, e.status);
  // Never log request bodies, answers or guess histories.
  console.error("Unhandled API error:", e instanceof Error ? e.message : "unknown");
  return json({ error: "server_error", message: "Something went wrong. Please try again." }, 500);
}

/** Reject non-JSON POSTs so plain cross-site form submissions can't drive the API. */
export async function readJson(req: Request): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    throw new GameError("bad_request", "Content-Type must be application/json", 415);
  }
  try {
    return await req.json();
  } catch {
    throw new GameError("bad_request", "Malformed JSON", 400);
  }
}
