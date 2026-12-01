/**
 * Capture README screenshots from a running server.
 *
 *   npm run build && npm start   # in another terminal (needs SESSION_SECRET)
 *   BASE_URL=http://localhost:3000 DATABASE_PATH=<same as server> npm run screenshots
 *
 * Writes PNGs to docs/screenshots/.
 */
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { chromium, devices, type Page } from "@playwright/test";
import manifest from "../data/answers.manifest.json";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = "docs/screenshots";

async function startGame(page: Page) {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Play World" }).click();
  await page.getByText("Temperature through the year").waitFor();
  await page.getByText("Loading map…").waitFor({ state: "hidden" });
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  const desktop = await browser.newContext({ viewport: { width: 1360, height: 860 }, colorScheme: "light" });
  const page = await desktop.newPage();
  await page.goto(`${BASE}/`);
  await page.screenshot({ path: `${OUT}/home.png` });

  await startGame(page);
  const search = page.getByRole("combobox", { name: "Search for a city" });
  await search.fill("paris");
  await page.getByRole("option").first().click();
  await page.getByText("Your pin:").waitFor();
  await page.screenshot({ path: `${OUT}/round.png` });

  // For a representative reveal, guess ~250 km from the answer. The answer is
  // read from the local database (screenshots only; the game never exposes it).
  const game = (await (await page.request.get(`${BASE}/api/game`)).json()) as {
    gameId: string;
    current: { roundId: string };
  };
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? "./.data/climate-guesser.db", { readOnly: true });
  const { city_id } = db.prepare("SELECT city_id FROM rounds WHERE round_id = ?").get(game.current.roundId) as {
    city_id: string;
  };
  db.close();
  const city = manifest.cities.find((c) => c.id === city_id)!;
  await page.request.post(`${BASE}/api/game/${game.gameId}/guess`, {
    data: { roundId: game.current.roundId, lat: city.lat + 1.6, lon: city.lon - 1.8 },
  });
  await page.reload();
  await page.getByRole("heading", { name: "What the clues showed" }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/reveal.png` });

  const mobile = await browser.newContext({ ...devices["Pixel 7"], colorScheme: "light" });
  const m = await mobile.newPage();
  await startGame(m);
  await m.screenshot({ path: `${OUT}/mobile.png` });

  await browser.close();
  console.log(`Saved screenshots to ${OUT}/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
