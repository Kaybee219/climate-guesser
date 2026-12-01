import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "cg_sid";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const DEV_SECRET = "dev-only-insecure-secret-change-me";

export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (≥16 chars) in production");
  }
  return DEV_SECRET;
}

export const newId = (bytes = 16) => randomBytes(bytes).toString("base64url");

function mac(id: string, secret: string) {
  return createHmac("sha256", secret).update(id).digest("base64url");
}

export function signSessionId(id: string, secret = sessionSecret()): string {
  return `${id}.${mac(id, secret)}`;
}

/** Returns the session ID if the cookie value carries a valid signature. */
export function verifySessionCookie(value: string | undefined, secret = sessionSecret()): string | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(mac(id, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) return null;
  return id;
}

export function cookieOptions(maxAgeMs = SESSION_TTL_MS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: Math.floor(maxAgeMs / 1000),
  };
}
