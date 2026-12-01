import { expect, type Page, test } from "@playwright/test";
import manifest from "../../data/answers.manifest.json";

async function startGame(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Play World" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByText("Temperature through the year")).toBeVisible();
}

async function pinMapCentre(page: Page) {
  const map = page.getByRole("application", { name: /place your guess/ });
  await expect(page.getByText("Loading map…")).toBeHidden();
  await map.click();
  await expect(page.getByText("Your pin:")).toBeVisible();
}

test.describe("Climate Guesser", () => {
  test("home reaches the first clue in one click and plays a full game", async ({ page }) => {
    await startGame(page);
    for (let round = 1; round <= 5; round++) {
      await expect(page.getByRole("banner")).toContainText(`${round} / 5`);
      await expect(page.getByRole("button", { name: "Lock guess" })).toBeDisabled();
      // All three clue types are visible.
      await expect(page.getByText(/Wind · January/)).toBeVisible();
      await expect(page.getByText(/Sun · Jan 15/)).toBeVisible();
      await pinMapCentre(page);
      await page.getByRole("button", { name: "Lock guess" }).click();
      await expect(page.getByRole("heading", { name: "What the clues showed" })).toBeVisible();
      await expect(page.getByText("Distance")).toBeVisible();
      const next = page.getByRole("button", { name: round === 5 ? "See results" : "Next round" }).first();
      await next.click();
    }
    await expect(page.getByText("Game complete", { exact: true })).toBeVisible();
    await expect(page.getByRole("table").first().locator("tbody tr")).toHaveCount(5);

    // Refreshing the summary keeps it.
    await page.reload();
    await expect(page.getByText("Game complete", { exact: true })).toBeVisible();

    // Play again starts a fresh game at round 1.
    await page.getByRole("button", { name: "Play again" }).click();
    await expect(page.getByRole("banner")).toContainText("1 / 5");
    await expect(page.getByRole("banner")).toContainText("Score0");
  });

  test("keyboard-only: month picker, city search, lock and advance", async ({ page }) => {
    await startGame(page);
    const jan = page.getByRole("radio", { name: "January" });
    await jan.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "February" })).toBeFocused();
    await expect(page.getByText(/Wind · February/)).toBeVisible();

    const search = page.getByRole("combobox", { name: "Search for a city" });
    await search.focus();
    await page.keyboard.type("reykjavik");
    await expect(page.getByRole("option").first()).toContainText("Reykjavík");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Your pin:.*Reykjavík/)).toBeVisible();

    // Tab through to the primary action without the mouse.
    const lock = page.getByRole("button", { name: "Lock guess" });
    for (let i = 0; i < 15 && !(await lock.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(lock).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("The answer", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next round" }).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("banner")).toContainText("2 / 5");
  });

  test("search handles accents, duplicates and empty results", async ({ page }) => {
    await startGame(page);
    const search = page.getByRole("combobox", { name: "Search for a city" });
    await search.fill("sao paulo");
    await expect(page.getByRole("option").first()).toContainText("São Paulo");
    await search.fill("santiago");
    await expect(page.getByRole("option", { name: /Santiago.*Chile/ })).toBeVisible();
    await expect(page.getByRole("option")).not.toHaveCount(1);
    await search.fill("qqqxqq");
    await expect(page.getByText(/No cities match/)).toBeVisible();
  });

  test("skip needs confirmation and scores zero", async ({ page }) => {
    await startGame(page);
    await page.getByRole("button", { name: "Skip round" }).click();
    const dialog = page.getByRole("dialog", { name: "Skip this round?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep playing" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Skip round" }).click();
    await dialog.getByRole("button", { name: "Skip round" }).click();
    await expect(page.getByText("Round skipped", { exact: true })).toBeVisible();
    await expect(page.getByRole("banner")).toContainText("Score0");
  });

  test("refresh keeps the draft pin before submission and the reveal after", async ({ page }) => {
    await startGame(page);
    await pinMapCentre(page);
    const pinText = await page.getByText("Your pin:").locator("..").innerText();
    await page.reload();
    await expect(page.getByText("Your pin:").locator("..")).toHaveText(pinText);
    await page.getByRole("button", { name: "Lock guess" }).click();
    await expect(page.getByText("The answer", { exact: true })).toBeVisible();
    const city = await page.locator("#reveal-h").innerText();
    await page.reload();
    await expect(page.locator("#reveal-h")).toHaveText(city);
  });

  test("double submission scores once", async ({ page }) => {
    await startGame(page);
    await pinMapCentre(page);
    const game = await page.evaluate(() => fetch("/api/game").then((r) => r.json()));
    const body = JSON.stringify({ roundId: game.current.roundId, lat: 10, lon: 10 });
    const results = await page.evaluate(
      ([id, b]) =>
        Promise.all(
          [0, 1, 2].map(() =>
            fetch(`/api/game/${id}/guess`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: b,
            }).then((r) => r.json()),
          ),
        ),
      [game.gameId, body] as const,
    );
    const totals = new Set(results.map((r: { totalScore: number }) => r.totalScore));
    expect(totals.size).toBe(1);
    const after = await page.evaluate(() => fetch("/api/game").then((r) => r.json()));
    expect(after.totalScore).toBe(results[0].totalScore);
    expect(after.current.reveal.points).toBe(results[0].totalScore);
  });

  test("answers cannot be read from HTML, JS or API before submission", async ({ page, request }) => {
    await startGame(page);
    const apiText = await page.evaluate(() => fetch("/api/game").then((r) => r.text()));
    expect(apiText).not.toMatch(/"(lat|lon|name|country|city|timeZone)"/);

    const html = await page.content();
    const scripts = await page.evaluate(() =>
      [...document.querySelectorAll("script[src]")].map((s) => (s as HTMLScriptElement).src),
    );
    const bundles = [html];
    for (const src of scripts) bundles.push(await (await request.get(src)).text());
    const all = bundles.join("\n");
    // Strings that exist only in the private manifest / profile file.
    expect(all).not.toContain("stdOffsetMinutes");
    expect(all).not.toContain("excludedMonthYears");
    for (const c of manifest.cities) expect(all).not.toContain(`"${c.timeZone}"`);
    // Profile data is not served as a public asset.
    expect((await request.get("/data/climate-profiles.json")).status()).toBe(404);
  });

  test("a tampered session cookie cannot read the game", async ({ page, context }) => {
    await startGame(page);
    const [cookie] = (await context.cookies()).filter((c) => c.name === "cg_sid");
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    await context.clearCookies();
    await context.addCookies([{ ...cookie, value: cookie.value.slice(0, -2) + "xx" }]);
    await page.reload();
    await expect(page.getByText("No game in progress")).toBeVisible();
  });

  test("unit preferences persist", async ({ page }) => {
    await startGame(page);
    await page.getByRole("button", { name: "Units" }).click();
    await page.getByText("°F", { exact: true }).click();
    await page.getByText("mph", { exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator("svg text", { hasText: "°F" }).first()).toBeVisible();
    await page.reload();
    await expect(page.locator("text=/\\d mph/").first()).toBeVisible();
  });

  test("@mobile stacked layout with an expandable map", async ({ page }) => {
    await startGame(page);
    const open = page.getByRole("button", { name: "Open map" }).last();
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Choose a location" });
    await expect(dialog).toBeVisible();
    await expect(page.getByText("Loading map…")).toBeHidden();
    await dialog.getByRole("application").tap();
    await expect(dialog.getByText("Your pin:")).toBeVisible();
    await dialog.getByRole("button", { name: "Back to clues" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Adjust pin", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Lock guess" }).last().click();
    await expect(page.getByText("The answer", { exact: true })).toBeVisible();
    // No horizontal scroll at phone width.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
