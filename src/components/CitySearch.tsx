"use client";
import { useId, useMemo, useRef, useState } from "react";
import { type CatalogRow, cityLabel, type IndexedCity, indexCatalog, searchCities } from "@/lib/search";

let catalogPromise: Promise<IndexedCity[]> | null = null;
function loadCatalog() {
  catalogPromise ??= fetch("/data/cities.json")
    .then((r) => {
      if (!r.ok) throw new Error(`Catalog HTTP ${r.status}`);
      return r.json() as Promise<{ rows: CatalogRow[] }>;
    })
    .then((d) => indexCatalog(d.rows))
    .catch((e) => {
      catalogPromise = null;
      throw e;
    });
  return catalogPromise;
}

export interface SearchPick {
  lat: number;
  lon: number;
  label: string;
}

/** ARIA 1.2 combobox with a listbox popup. */
export function CitySearch({ onSelect, disabled }: { onSelect: (p: SearchPick) => void; disabled?: boolean }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState<IndexedCity[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => (index ? searchCities(index, query) : []), [index, query]);

  const ensureLoaded = () => {
    if (index || status === "loading") return;
    setStatus("loading");
    loadCatalog().then(
      (i) => {
        setIndex(i);
        setStatus("idle");
      },
      () => setStatus("error"),
    );
  };

  const choose = (c: IndexedCity) => {
    const label = cityLabel(c);
    onSelect({ lat: c.lat, lon: c.lon, label });
    setQuery(label);
    setOpen(false);
  };

  const showList = open && query.trim().length > 0;
  const listId = `${id}-list`;
  const optId = (i: number) => `${id}-opt-${i}`;

  return (
    <div className="relative">
      <label htmlFor={`${id}-input`} className="sr-only">
        Search for a city
      </label>
      <div className="relative">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
        >
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? optId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search for a city"
          disabled={disabled}
          value={query}
          onFocus={() => {
            ensureLoaded();
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onChange={(e) => {
            ensureLoaded();
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, Math.max(0, results.length - 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              if (showList && results[active]) {
                e.preventDefault();
                choose(results[active]);
              }
            } else if (e.key === "Escape") {
              if (showList) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              } else if (query) {
                e.preventDefault();
                e.stopPropagation();
                setQuery("");
              }
            }
          }}
          className="h-11 w-full rounded-lg border border-line bg-white pr-10 pl-9 text-base text-ink placeholder:text-ink-soft"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-1 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-md text-ink-soft hover:bg-black/5"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Matching cities"
        hidden={!showList}
        className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg"
      >
        {status === "loading" && <li className="px-3 py-2 text-sm text-ink-soft">Loading cities…</li>}
        {status === "error" && (
          <li className="px-3 py-2 text-sm text-coral-ink">City list unavailable. Place a pin on the map instead.</li>
        )}
        {index && results.length === 0 && (
          <li className="px-3 py-2 text-sm text-ink-soft">
            No cities match “{query.trim()}”. Try another spelling, or pin the map.
          </li>
        )}
        {results.map((c, i) => (
          <li
            key={`${c.name}-${c.lat}-${c.lon}`}
            id={optId(i)}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
            onMouseEnter={() => setActive(i)}
            className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 ${i === active ? "bg-ink text-white" : "text-ink"}`}
          >
            <span className="font-semibold">{c.name}</span>
            <span className={`text-xs ${i === active ? "text-white/85" : "text-ink-soft"}`}>
              {[c.region, c.country].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {showList && index ? `${results.length} result${results.length === 1 ? "" : "s"}` : ""}
      </p>
    </div>
  );
}
