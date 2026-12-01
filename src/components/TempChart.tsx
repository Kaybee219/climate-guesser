"use client";
import { useEffect, useId, useRef, useState } from "react";
import { MONTHS_LONG, MONTHS_SHORT } from "@/lib/climate";
import type { Prefs } from "@/lib/prefs";
import { convertTemp, formatTemp } from "@/lib/units";

interface Props {
  tempC: number[];
  domainC: [number, number];
  month: number;
  onMonth: (m: number) => void;
  prefs: Prefs;
  compact?: boolean;
}

const M = { top: 16, right: 12, bottom: 34, left: 44 };

function niceTicks(lo: number, hi: number, step: number) {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

export function TempChart({ tempC, domainC, month, onMonth, prefs, compact }: Props) {
  // Draw in CSS pixels so labels stay legible from 320 px phones to wide screens.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? 220 : 280;
  const short = compact || W < 420;
  const titleId = useId();
  const descId = useId();
  const unit = prefs.temp;
  const values = tempC.map((c) => convertTemp(c, unit));
  const lo = convertTemp(domainC[0], unit);
  const hi = convertTemp(domainC[1], unit);
  const ih = H - M.top - M.bottom;
  const iw = W - M.left - M.right;
  const band = iw / 12;
  const x = (i: number) => M.left + band * (i + 0.5);
  const y = (v: number) => M.top + ih * (1 - (v - lo) / (hi - lo));
  const ticks = niceTicks(lo, hi, unit === "F" ? 20 : 10);
  const freezing = unit === "F" ? 32 : 0;
  const showFreezing = freezing >= lo && freezing <= hi;
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const sel = values[month];
  const labelAbove = y(sel) > M.top + 30;

  return (
    <figure ref={box} className="m-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-manipulation select-none"
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
      >
        <title id={titleId}>Monthly mean temperature, January to December</title>
        <desc id={descId}>
          {`Line chart. ${MONTHS_LONG[month]} is selected at ${formatTemp(tempC[month], unit)}. Full values are in the monthly data table.`}
        </desc>
        {/* Selected month band */}
        <rect x={M.left + band * month} y={M.top} width={band} height={ih} fill="#14274e" opacity={0.07} rx={4} />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="#ddd4c0" strokeWidth={1} />
            <text
              x={M.left - 8}
              y={y(t)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={13}
              fill="#44557a"
              className="tabular"
            >
              {`${t.toFixed(0).replace("-", "−")}°`}
            </text>
          </g>
        ))}
        {showFreezing && (
          <g>
            <line
              x1={M.left}
              x2={W - M.right}
              y1={y(freezing)}
              y2={y(freezing)}
              stroke="#14274e"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <text x={W - M.right - 4} y={y(freezing) + 15} textAnchor="end" fontSize={12} fill="#14274e">
              {unit === "F" ? "32 °F freezing" : "0 °C freezing"}
            </text>
          </g>
        )}
        <text
          x={14}
          y={M.top + ih / 2}
          transform={`rotate(-90 14 ${M.top + ih / 2})`}
          textAnchor="middle"
          fontSize={12}
          fill="#44557a"
        >
          {`°${unit}`}
        </text>
        <path d={path} fill="none" stroke="#d9583c" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {values.map((v, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(v)}
            r={i === month ? 7 : 4}
            fill={i === month ? "#d9583c" : "#fffcf6"}
            stroke="#d9583c"
            strokeWidth={2.5}
          />
        ))}
        <text
          x={Math.min(Math.max(x(month), M.left + 30), W - M.right - 30)}
          y={labelAbove ? y(sel) - 14 : y(sel) + 24}
          textAnchor="middle"
          fontSize={15}
          fontWeight={700}
          fill="#a63a22"
          className="tabular"
        >
          {formatTemp(tempC[month], unit)}
        </text>
        {MONTHS_SHORT.map((m, i) => (
          <text
            key={m}
            x={x(i)}
            y={H - 12}
            textAnchor="middle"
            fontSize={13}
            fontWeight={i === month ? 700 : 400}
            fill={i === month ? "#14274e" : "#44557a"}
          >
            {short ? m[0] : m}
          </text>
        ))}
        {/* Pointer targets: one column per month (keyboard users use the month buttons). */}
        {MONTHS_SHORT.map((m, i) => (
          <rect
            key={`hit-${m}`}
            x={M.left + band * i}
            y={0}
            width={band}
            height={H}
            fill="transparent"
            onClick={() => onMonth(i)}
            style={{ cursor: "pointer" }}
            aria-hidden="true"
          />
        ))}
      </svg>
    </figure>
  );
}

/** Roving-tabindex radio group for months, plus Jan/Jul quick access. */
export function MonthPicker({ month, onMonth }: { month: number; onMonth: (m: number) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (next: number) => {
    const m = (next + 12) % 12;
    onMonth(m);
    refs.current[m]?.focus();
  };
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div role="radiogroup" aria-label="Month" className="grid grid-cols-6 gap-1 sm:grid-cols-12">
        {MONTHS_SHORT.map((m, i) => (
          <button
            key={m}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={i === month}
            aria-label={MONTHS_LONG[i]}
            tabIndex={i === month ? 0 : -1}
            onClick={() => onMonth(i)}
            onKeyDown={(e) => {
              const keys: Record<string, number> = {
                ArrowRight: i + 1,
                ArrowDown: i + 1,
                ArrowLeft: i - 1,
                ArrowUp: i - 1,
                Home: 0,
                End: 11,
              };
              if (e.key in keys) {
                e.preventDefault();
                move(keys[e.key]);
              }
            }}
            className={`min-h-11 rounded-md text-sm font-medium sm:min-h-9 ${
              i === month ? "bg-ink text-white" : "bg-white/60 text-ink hover:bg-white"
            } border border-line`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="flex gap-2" aria-label="Seasonal comparison">
        <button
          type="button"
          className="btn-secondary min-h-9 px-3"
          onClick={() => onMonth(0)}
          aria-pressed={month === 0}
        >
          January
        </button>
        <button
          type="button"
          className="btn-secondary min-h-9 px-3"
          onClick={() => onMonth(6)}
          aria-pressed={month === 6}
        >
          July
        </button>
      </div>
    </div>
  );
}
