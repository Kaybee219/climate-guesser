import type { Metadata } from "next";
import { GameScreen } from "@/components/GameScreen";

export const metadata: Metadata = { title: "Play" };

/** Static shell; all game state is fetched client-side from the session API. */
export default function PlayPage() {
  return <GameScreen />;
}
