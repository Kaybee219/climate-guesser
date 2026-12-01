"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Prefs } from "@/lib/prefs";

export function Settings({ prefs, setPrefs }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        className="btn-ghost px-3"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5">
          <path d="M3 6h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="7" cy="6" r="2.2" fill="#fffcf6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="13" cy="14" r="2.2" fill="#fffcf6" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span>Units</span>
      </button>
      <div ref={panel} id={id} hidden={!open} className="panel absolute right-0 z-40 mt-2 w-64 p-4 shadow-lg">
        <UnitGroup
          legend="Temperature"
          value={prefs.temp}
          options={[
            ["C", "°C"],
            ["F", "°F"],
          ]}
          onChange={(v) => setPrefs({ temp: v as Prefs["temp"] })}
        />
        <UnitGroup
          legend="Wind speed"
          value={prefs.speed}
          options={[
            ["kmh", "km/h"],
            ["mph", "mph"],
          ]}
          onChange={(v) => setPrefs({ speed: v as Prefs["speed"] })}
        />
        <p className="mt-3 text-xs text-ink-soft">Saved on this device.</p>
      </div>
    </div>
  );
}

function UnitGroup({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="mt-2 first:mt-0">
      <legend className="eyebrow mb-1.5">{legend}</legend>
      <div className="flex gap-2">
        {options.map(([v, label]) => (
          <label
            key={v}
            className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
              value === v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
