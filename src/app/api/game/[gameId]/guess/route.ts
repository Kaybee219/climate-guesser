import { GameError, parseGuess, submitGuess } from "@/server/game";
import { errorResponse, gameContext, json, readJson, readSession } from "@/server/http";

/** Lock a guess (or skip) for the current round. Idempotent per round. */
export async function POST(req: Request, ctx: RouteContext<"/api/game/[gameId]/guess">) {
  try {
    const { gameId } = await ctx.params;
    const sid = await readSession();
    if (!sid) throw new GameError("no_game", "Your session has ended. Start a new game.", 404);
    const input = parseGuess(await readJson(req));
    return json(submitGuess(gameContext(), sid, gameId, input));
  } catch (e) {
    return errorResponse(e);
  }
}
