"use client";
import type { Prefs } from "@/lib/prefs";
import { convertTemp, formatSpeed, formatTemp } from "@/lib/units";

/** Replace [[temp:x]], [[tempDelta:x]] and [[speed:x]] tokens with unit-aware text. */
export function renderTokens(text: string, prefs: Prefs): string {
  return text.replace(/\[\[(temp|tempDelta|speed):(-?[\d.]+)\]\]/g, (_, kind: string, raw: string) => {
    const v = Number(raw);
    if (kind === "temp") return formatTemp(v, prefs.temp);
    if (kind === "speed") return formatSpeed(v, prefs.speed);
    // A temperature difference scales but does not offset.
    const d = prefs.temp === "F" ? convertTemp(v, "F") - 32 : v;
    return `${d.toFixed(1)} °${prefs.temp}`;
  });
}

export function Explanation({ notes, prefs }: { notes: string[]; prefs: Prefs }) {
  return (
    <ul className="space-y-2 text-sm leading-relaxed text-ink">
      {notes.map((n, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
          <span>{renderTokens(n, prefs)}</span>
        </li>
      ))}
    </ul>
  );
}
