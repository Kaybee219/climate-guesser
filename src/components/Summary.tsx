"use client";
import { type RefObject, useState } from "react";
import { formatDistanceKm } from "@/lib/geo";
import type { Prefs } from "@/lib/prefs";
import { MAX_GAME_POINTS, MAX_ROUND_POINTS } from "@/lib/scoring";
import type { PublicGame } from "@/lib/types";
import { SolarCard, WindCard } from "./ClueCards";
import { Explanation } from "./Explanation";
import { TempChart } from "./TempChart";

/** Spoiler-free share text: scores only, never city names. */
export function shareText(game: PublicGame): string {
  const rows = game.history.map((h) => {
    const filled = Math.round((h.reveal.points / MAX_ROUND_POINTS) * 5);
    const bar = "▰".repeat(filled) + "▱".repeat(5 - filled);
    return `Round ${h.number}: ${bar} ${h.reveal.skipped ? "skipped" : h.reveal.points.toLocaleString("en-US")}`;
  });
  return [
    `Climate Guesser · World`,
    `${game.totalScore.toLocaleString("en-US")} / ${MAX_GAME_POINTS.toLocaleString("en-US")}`,
    ...rows,
  ].join("\n");
}

export function Summary({
  game,
  prefs,
  onPlayAgain,
  busy,
  headingRef,
}: {
  game: PublicGame;
  prefs: Prefs;
  onPlayAgain: () => void;
  busy: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");
  const [month, setMonth] = useState(0);
  const pct = Math.round((game.totalScore / MAX_GAME_POINTS) * 100);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText(game));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <section className="panel p-6 text-center" aria-labelledby="summary-h">
        <p className="eyebrow">Game complete</p>
        <h1 id="summary-h" ref={headingRef} tabIndex={-1} className="tabular mt-1 text-4xl font-bold">
          {game.totalScore.toLocaleString("en-US")}
          <span className="text-xl font-normal text-ink-soft"> / {MAX_GAME_POINTS.toLocaleString("en-US")}</span>
        </h1>
        <div className="mx-auto mt-4 h-2.5 max-w-sm overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={onPlayAgain} disabled={busy}>
            {busy ? "Starting…" : "Play again"}
          </button>
          <button type="button" className="btn-secondary" onClick={copy}>
            Copy score summary
          </button>
        </div>
        <p className="mt-2 min-h-5 text-sm text-ink-soft" role="status">
          {copied === "ok"
            ? "Copied. The summary doesn't include any answers."
            : copied === "fail"
              ? "Couldn't copy. Your browser blocked clipboard access."
              : ""}
        </p>
      </section>

      <section className="panel overflow-x-auto p-2 sm:p-4" aria-labelledby="rounds-h">
        <h2 id="rounds-h" className="px-2 pt-2 text-lg font-bold">
          Your rounds
        </h2>
        <table className="tabular mt-2 w-full min-w-[420px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              <th scope="col" className="px-2 py-2 font-medium">
                Round
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                City
              </th>
              <th scope="col" className="px-2 py-2 font-medium">
                Distance
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Points
              </th>
            </tr>
          </thead>
          <tbody>
            {game.history.map((h) => (
              <tr key={h.number} className="border-b border-line/60">
                <td className="px-2 py-2">{h.number}</td>
                <th scope="row" className="px-2 py-2 font-semibold">
                  {h.reveal.city.name}, <span className="font-normal text-ink-soft">{h.reveal.city.country}</span>
                </th>
                <td className="px-2 py-2">
                  {h.reveal.skipped
                    ? "Skipped"
                    : h.reveal.distanceKm === null
                      ? "—"
                      : formatDistanceKm(h.reveal.distanceKm)}
                </td>
                <td className="px-2 py-2 text-right font-semibold">{h.reveal.points.toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="review-h" className="flex flex-col gap-3">
        <h2 id="review-h" className="text-lg font-bold">
          Round review
        </h2>
        {game.history.map((h) => (
          <details key={h.number} className="panel">
            <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-semibold">
              Round {h.number}: {h.reveal.city.name}
              <span className="ml-auto text-sm font-normal text-ink-soft tabular">
                {h.reveal.points.toLocaleString("en-US")} pts
              </span>
            </summary>
            <div className="grid gap-4 border-t border-line p-4 lg:grid-cols-[3fr_2fr]">
              <div>
                <TempChart
                  tempC={h.clues.tempC}
                  domainC={h.clues.chartDomainC}
                  month={month}
                  onMonth={setMonth}
                  prefs={prefs}
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <WindCard windKmh={h.clues.windKmh} month={month} prefs={prefs} />
                  <SolarCard solar={h.clues.solar} month={month} />
                </div>
              </div>
              <Explanation notes={h.reveal.explanation} prefs={prefs} />
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
