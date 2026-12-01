import { currentGame, GameError, startGame } from "@/server/game";
import { ensureSession, errorResponse, gameContext, json, readSession } from "@/server/http";

/** Read or resume the latest game for this guest session. */
export async function GET() {
  try {
    const sid = await readSession();
    if (!sid) throw new GameError("no_game", "No game in progress", 404);
    return json(currentGame(gameContext(), sid));
  } catch (e) {
    return errorResponse(e);
  }
}

/** Start a new game (abandons any unfinished one for this session). */
export async function POST() {
  try {
    const sid = await ensureSession();
    return json(startGame(gameContext(), sid), 201);
  } catch (e) {
    return errorResponse(e);
  }
}
