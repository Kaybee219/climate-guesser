import { advanceGame, GameError } from "@/server/game";
import { errorResponse, gameContext, json, readJson, readSession } from "@/server/http";

/** Move from a revealed round to the next round, or to the summary. Idempotent. */
export async function POST(req: Request, ctx: RouteContext<"/api/game/[gameId]/advance">) {
  try {
    const { gameId } = await ctx.params;
    const sid = await readSession();
    if (!sid) throw new GameError("no_game", "Your session has ended. Start a new game.", 404);
    const body = (await readJson(req)) as { roundId?: unknown } | null;
    return json(advanceGame(gameContext(), sid, gameId, body?.roundId));
  } catch (e) {
    return errorResponse(e);
  }
}
