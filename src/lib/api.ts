import type { PublicGame } from "./types";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call(path: string, init?: RequestInit): Promise<PublicGame> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiError("network", "Can't reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.error ?? "server_error", data?.message ?? `Request failed (${res.status})`, res.status);
  }
  return data as PublicGame;
}

export const api = {
  current: () => call("/api/game"),
  start: () => call("/api/game", { method: "POST" }),
  guess: (gameId: string, roundId: string, lat: number, lon: number) =>
    call(`/api/game/${encodeURIComponent(gameId)}/guess`, {
      method: "POST",
      body: JSON.stringify({ roundId, lat, lon }),
    }),
  skip: (gameId: string, roundId: string) =>
    call(`/api/game/${encodeURIComponent(gameId)}/guess`, {
      method: "POST",
      body: JSON.stringify({ roundId, skip: true }),
    }),
  advance: (gameId: string, roundId: string) =>
    call(`/api/game/${encodeURIComponent(gameId)}/advance`, {
      method: "POST",
      body: JSON.stringify({ roundId }),
    }),
};
