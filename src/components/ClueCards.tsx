"use client";
import { useId } from "react";
import { MONTHS_LONG, MONTHS_SHORT } from "@/lib/climate";
import type { Prefs } from "@/lib/prefs";
import type { SolarDay } from "@/lib/solar";
import type { RoundClues } from "@/lib/types";
import { formatClock, formatDuration, formatSpeed, formatTemp } from "@/lib/units";

function MiniBars({ values, max, month, color }: { values: number[]; max: number; month: number; color: string }) {
  return (
    <svg viewBox="0 0 120 28" className="mt-3 h-7 w-full" aria-hidden="true" preserveAspectRatio="none">
      {values.map((v, i) => {
        const h = Math.max(1.5, (v / max) * 26);
        return (
          <rect
            key={i}
            x={i * 10 + 1.5}
            y={28 - h}
            width={7}
            height={h}
            rx={1.5}
            fill={color}
            opacity={i === month ? 1 : 0.35}
          />
        );
      })}
    </svg>
  );
}

export function WindCard({ windKmh, month, prefs }: { windKmh: number[]; month: number; prefs: Prefs }) {
  const hid = useId();
  return (
    <section className="panel p-4" aria-labelledby={hid}>
      <h3 id={hid} className="eyebrow">
        Wind · {MONTHS_LONG[month]}
      </h3>
      <p className="tabular mt-1 text-3xl font-bold text-teal" aria-live="polite">
        {formatSpeed(windKmh[month], prefs.speed)}
      </p>
      <p className="mt-1 text-sm text-ink-soft">Mean wind speed at 10 m above ground</p>
      <MiniBars values={windKmh} max={Math.max(25, ...windKmh)} month={month} color="#2c6b64" />
      <div className="mt-1 flex justify-between text-[11px] text-ink-soft" aria-hidden="true">
        <span>Jan</span>
        <span>Dec</span>
      </div>
    </section>
  );
}

function solarText(s: SolarDay) {
  if (s.state === "polar_night")
    return { rise: "No sunrise", set: "No sunset", note: "Polar night: the sun stays below the horizon all day." };
  if (s.state === "polar_day")
    return { rise: "No sunset", set: "Sun up all day", note: "Midnight sun: the sun stays above the horizon all day." };
  return { rise: formatClock(s.sunriseMin!), set: formatClock(s.sunsetMin!), note: null };
}

export function SolarCard({ solar, month }: { solar: SolarDay[]; month: number }) {
  const s = solar[month];
  const t = solarText(s);
  const hid = useId();
  return (
    <section className="panel p-4" aria-labelledby={hid}>
      <h3 id={hid} className="eyebrow">
        Sun · {MONTHS_SHORT[month]} 15
      </h3>
      {s.state === "normal" ? (
        <dl className="tabular mt-1 grid grid-cols-3 gap-2" aria-live="polite">
          <div>
            <dt className="text-xs text-ink-soft">Sunrise</dt>
            <dd className="text-xl font-bold text-amber-ink">{t.rise}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-soft">Sunset</dt>
            <dd className="text-xl font-bold text-amber-ink">{t.set}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-soft">Daylight</dt>
            <dd className="text-xl font-bold text-ink">{formatDuration(s.daylightMin)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-1 text-lg font-bold text-amber-ink" aria-live="polite">
          {t.note}
        </p>
      )}
      <p className="mt-1 text-sm text-ink-soft">
        Local standard time, 15th of each month. Daylight length, and how much it changes through the year, hints at
        latitude.
      </p>
      <MiniBars values={solar.map((d) => d.daylightMin)} max={1440} month={month} color="#c4830f" />
      <div className="mt-1 flex justify-between text-[11px] text-ink-soft" aria-hidden="true">
        <span>Jan</span>
        <span>Daylight by month</span>
        <span>Dec</span>
      </div>
    </section>
  );
}

export function DataTable({ clues, prefs, month }: { clues: RoundClues; prefs: Prefs; month: number }) {
  return (
    <details className="panel group p-0">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">
        Monthly data table
      </summary>
      <div className="overflow-x-auto px-2 pb-3">
        <table className="tabular w-full min-w-[520px] text-left text-sm">
          <caption className="sr-only">
            Monthly mean temperature and wind (1991–2020 reanalysis averages) with sunrise, sunset and daylight on the
            15th of each month in local standard time
          </caption>
          <thead>
            <tr className="border-b border-line text-ink-soft">
              <th scope="col" className="px-2 py-1.5 font-medium">
                Month
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Mean temp
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Wind (10 m)
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Sunrise
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Sunset
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                Daylight
              </th>
            </tr>
          </thead>
          <tbody>
            {MONTHS_LONG.map((m, i) => {
              const s = clues.solar[i];
              const t = solarText(s);
              return (
                <tr key={m} className={`border-b border-line/60 ${i === month ? "bg-ink/5 font-semibold" : ""}`}>
                  <th scope="row" className="px-2 py-1.5 font-medium">
                    {m}
                  </th>
                  <td className="px-2 py-1.5">{formatTemp(clues.tempC[i], prefs.temp)}</td>
                  <td className="px-2 py-1.5">{formatSpeed(clues.windKmh[i], prefs.speed)}</td>
                  <td className="px-2 py-1.5">{s.state === "normal" ? t.rise : "—"}</td>
                  <td className="px-2 py-1.5">{s.state === "normal" ? t.set : "—"}</td>
                  <td className="px-2 py-1.5">
                    {s.state === "normal"
                      ? formatDuration(s.daylightMin)
                      : s.state === "polar_day"
                        ? "24 h (midnight sun)"
                        : "0 h (polar night)"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
