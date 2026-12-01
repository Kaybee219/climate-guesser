"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { SpeedUnit, TempUnit } from "./units";

export interface Prefs {
  temp: TempUnit;
  speed: SpeedUnit;
}

const KEY = "climate-guesser:prefs";
const DEFAULTS: Prefs = { temp: "C", speed: "kmh" };
const listeners = new Set<() => void>();
let cache: Prefs | null = null;

function read(): Prefs {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    cache = {
      temp: parsed.temp === "F" ? "F" : "C",
      speed: parsed.speed === "mph" ? "mph" : "kmh",
    };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Unit preferences, persisted to localStorage (best effort). */
export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  const set = useCallback((p: Partial<Prefs>) => {
    cache = { ...read(), ...p };
    try {
      localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      /* storage unavailable: keep in memory only */
    }
    listeners.forEach((l) => l());
  }, []);
  return [prefs, set];
}
