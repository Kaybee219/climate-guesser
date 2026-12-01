"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { formatDistanceKm, type LatLon } from "@/lib/geo";
import { DEFAULT_VIEW, type MapView } from "@/lib/mapView";
import { usePrefs } from "@/lib/prefs";
import { MAX_ROUND_POINTS } from "@/lib/scoring";
import type { PublicGame } from "@/lib/types";
import { CitySearch } from "./CitySearch";
import { DataTable, SolarCard, WindCard } from "./ClueCards";
import { ConfirmDialog } from "./ConfirmDialog";
import { Explanation } from "./Explanation";
import { Settings } from "./Settings";
import { Summary } from "./Summary";
import { MonthPicker, TempChart } from "./TempChart";
import { LogoMark } from "./LogoMark";
import { WorldMap } from "./WorldMap";

type Screen =
  | { kind: "loading" }
  | { kind: "none"; message?: string }
  | { kind: "expired" }
  | { kind: "error"; message: string }
  | { kind: "game"; game: PublicGame };

type Draft = LatLon & { label?: string };

const draftKey = (roundId: string) => `climate-guesser:draft:${roundId}`;

function readDraft(roundId: string): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey(roundId)) ?? "null");
    return d && Number.isFinite(d.lat) && Number.isFinite(d.lon) ? d : null;
  } catch {
    return null;
  }
}

function writeDraft(roundId: string, d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(draftKey(roundId), JSON.stringify(d));
    else sessionStorage.removeItem(draftKey(roundId));
  } catch {
    /* ignore */
  }
}

function screenForError(e: unknown): Screen {
  if (e instanceof ApiError && e.status === 410) return { kind: "expired" };
  if (e instanceof ApiError && e.status === 404) return { kind: "none" };
  return { kind: "error", message: e instanceof Error ? e.message : "Could not load your game." };
}

export const fmtLatLon = (p: LatLon) =>
  `${Math.abs(p.lat).toFixed(1)}°${p.lat >= 0 ? "N" : "S"}, ${Math.abs(p.lon).toFixed(1)}°${p.lon >= 0 ? "E" : "W"}`;

export function GameScreen() {
  const [prefs, setPrefs] = usePrefs();
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [month, setMonth] = useState(0);
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [view, setView] = useState<MapView>(DEFAULT_VIEW);
  const [mapOpen, setMapOpen] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const openBtn = useRef<HTMLElement | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const game = screen.kind === "game" ? screen.game : null;
  const roundId = game?.current.roundId ?? null;
  const reveal = game?.current.reveal ?? null;

  // Reset per-round UI when the round changes (render-phase sync, no effect).
  const [seenRound, setSeenRound] = useState<string | null>(null);
  if (roundId !== seenRound) {
    setSeenRound(roundId);
    setMonth(0);
    setView(DEFAULT_VIEW);
    setDraftState(roundId && typeof window !== "undefined" ? readDraft(roundId) : null);
  }

  const setDraft = (d: Draft | null) => {
    setDraftState(d);
    if (roundId) writeDraft(roundId, d);
  };

  const load = useCallback(async () => {
    try {
      setScreen({ kind: "game", game: await api.current() });
    } catch (e) {
      setScreen(screenForError(e));
    }
  }, []);

  const handleError = useCallback(
    (e: unknown, keepDraftMsg?: string) => {
      if (e instanceof ApiError) {
        if (e.status === 410) return setScreen({ kind: "expired" });
        if (e.code === "no_game" || e.status === 404)
          return setScreen({ kind: "none", message: "That game is no longer available." });
        if (e.status === 409) return void load();
        setBanner(keepDraftMsg ? `${e.message} ${keepDraftMsg}` : e.message);
        return;
      }
      setBanner("Something went wrong. Please try again.");
    },
    [load],
  );

  useEffect(() => {
    let alive = true;
    api.current().then(
      (g) => alive && setScreen({ kind: "game", game: g }),
      (e) => alive && setScreen(screenForError(e)),
    );
    return () => {
      alive = false;
    };
  }, []);

  // Body scroll lock while the mobile map is expanded.
  useEffect(() => {
    if (!mapOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    overlay.current?.querySelector<HTMLElement>("[role=application]")?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mapOpen]);

  const openMap = (e: React.MouseEvent<HTMLElement>) => {
    openBtn.current = e.currentTarget;
    setMapOpen(true);
  };

  const closeMap = () => {
    setMapOpen(false);
    requestAnimationFrame(() => openBtn.current?.focus());
  };

  const start = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const g = await api.start();
      setScreen({ kind: "game", game: g });
      setAnnounce("New game started. Round 1 of 5.");
      requestAnimationFrame(() => heading.current?.focus());
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  };

  const lock = async () => {
    if (!game || !draft || busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const g = await api.guess(game.gameId, game.current.roundId, draft.lat, draft.lon);
      setScreen({ kind: "game", game: g });
      writeDraft(game.current.roundId, null);
      setMapOpen(false);
      const r = g.current.reveal;
      requestAnimationFrame(() =>
        document.getElementById("reveal-h")?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      if (r) {
        setAnnounce(
          `Guess locked. The answer was ${r.city.name}, ${r.city.country}. ${r.distanceKm !== null ? formatDistanceKm(r.distanceKm) + " away. " : ""}${r.points.toLocaleString("en-US")} points.`,
        );
      }
    } catch (e) {
      handleError(e, "Your pin is still placed.");
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    setConfirmSkip(false);
    if (!game || busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const g = await api.skip(game.gameId, game.current.roundId);
      setScreen({ kind: "game", game: g });
      writeDraft(game.current.roundId, null);
      setMapOpen(false);
      const r = g.current.reveal;
      if (r) setAnnounce(`Round skipped. The answer was ${r.city.name}, ${r.city.country}. 0 points.`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (!game || busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const g = await api.advance(game.gameId, game.current.roundId);
      setScreen({ kind: "game", game: g });
      setAnnounce(g.status === "complete" ? "Game complete. Showing results." : `Round ${g.current.number} of 5.`);
      window.scrollTo({ top: 0 });
      requestAnimationFrame(() => heading.current?.focus());
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  };

  const pick = (p: LatLon, label?: string) => {
    setDraft({ ...p, label });
    setAnnounce(`Pin placed ${label ? `at ${label}` : `at ${fmtLatLon(p)}`}.`);
  };

  // Focus trap for the expanded mobile map.
  const trapKeys = (e: React.KeyboardEvent) => {
    if (!mapOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeMap();
      return;
    }
    if (e.key !== "Tab" || !overlay.current) return;
    const items = [
      ...overlay.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex="0"], a[href]',
      ),
    ].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-3 lg:px-5">
          <Link href="/" className="flex items-center gap-2 rounded font-bold text-ink">
            <LogoMark />
            <span className="hidden sm:inline">Climate Guesser</span>
          </Link>
          {game && game.status !== "complete" && (
            <dl className="tabular ml-auto flex items-center gap-4 text-sm sm:gap-6">
              <div className="flex items-baseline gap-1.5">
                <dt className="text-ink-soft">Round</dt>
                <dd className="font-bold">
                  {game.current.number} / {game.totalRounds}
                </dd>
              </div>
              <div className="flex items-baseline gap-1.5">
                <dt className="text-ink-soft">Score</dt>
                <dd className="font-bold">{game.totalScore.toLocaleString("en-US")}</dd>
              </div>
            </dl>
          )}
          <div className={game && game.status !== "complete" ? "" : "ml-auto"}>
            <Settings prefs={prefs} setPrefs={setPrefs} />
          </div>
        </div>
      </header>

      <div className="sr-only" aria-live="polite" role="status">
        {announce}
      </div>

      <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-3 py-4 lg:px-5">
        {banner && (
          <div
            role="alert"
            className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-coral bg-[#fdecE7] px-4 py-3 text-sm text-coral-ink"
          >
            <span className="flex-1">{banner}</span>
            <button type="button" className="btn-secondary min-h-9" onClick={() => setBanner(null)}>
              Dismiss
            </button>
          </div>
        )}

        {screen.kind === "loading" && <LoadingState />}

        {screen.kind === "error" && (
          <StateCard title="We couldn't load your game" body={screen.message}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setBanner(null);
                setScreen({ kind: "loading" });
                void load();
              }}
            >
              Retry
            </button>
          </StateCard>
        )}

        {screen.kind === "none" && (
          <StateCard title="No game in progress" body={screen.message ?? "Start a World game to get your first clue."}>
            <button type="button" className="btn-primary" onClick={start} disabled={busy}>
              {busy ? "Starting…" : "Play World"}
            </button>
          </StateCard>
        )}

        {screen.kind === "expired" && (
          <StateCard
            title="This game has expired"
            body="Games are kept for 24 hours after your last move. Your score for it wasn't saved."
          >
            <button type="button" className="btn-primary" onClick={start} disabled={busy}>
              Start a new game
            </button>
          </StateCard>
        )}

        {game && game.dataset.fixture && (
          <p className="mb-3 rounded-lg border border-amber bg-[#fdf3dd] px-4 py-2 text-sm text-amber-ink">
            Development fixtures: these clues are placeholder data, not verified climate records.
          </p>
        )}

        {game && game.status === "complete" && (
          <Summary game={game} prefs={prefs} onPlayAgain={start} busy={busy} headingRef={heading} />
        )}

        {game && game.status !== "complete" && (
          <>
            <h1 ref={heading} tabIndex={-1} className="sr-only">
              Round {game.current.number} of {game.totalRounds}
              {reveal ? ": reveal" : ""}
            </h1>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              {/* Clues */}
              <div className="flex min-w-0 flex-col gap-4">
                <section className="panel p-4 sm:p-5" aria-labelledby="chart-h">
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                    <h2 id="chart-h" className="text-lg font-bold">
                      Temperature through the year
                    </h2>
                    <p className="text-xs text-ink-soft">Monthly mean at 2 m · 1991–2020 reanalysis averages</p>
                  </div>
                  <TempChart
                    tempC={game.current.clues.tempC}
                    domainC={game.current.clues.chartDomainC}
                    month={month}
                    onMonth={setMonth}
                    prefs={prefs}
                  />
                  <div className="mt-3">
                    <MonthPicker month={month} onMonth={setMonth} />
                  </div>
                </section>
                <div className="grid gap-4 sm:grid-cols-2">
                  <WindCard windKmh={game.current.clues.windKmh} month={month} prefs={prefs} />
                  <SolarCard solar={game.current.clues.solar} month={month} />
                </div>
                <DataTable clues={game.current.clues} prefs={prefs} month={month} />
              </div>

              {/* Map + actions */}
              <div className="min-w-0">
                <div
                  ref={overlay}
                  onKeyDown={trapKeys}
                  role={mapOpen ? "dialog" : undefined}
                  aria-modal={mapOpen || undefined}
                  aria-label={mapOpen ? "Choose a location" : undefined}
                  className={
                    mapOpen
                      ? "fixed inset-0 z-50 flex flex-col gap-3 bg-paper p-3"
                      : "flex flex-col gap-3 lg:sticky lg:top-4"
                  }
                >
                  {mapOpen && (
                    <div className="flex items-center justify-between">
                      <p className="font-bold">Choose a location</p>
                      <button type="button" className="btn-secondary" onClick={closeMap}>
                        Back to clues
                      </button>
                    </div>
                  )}

                  {!reveal && (
                    <CitySearch
                      onSelect={(p) => {
                        pick({ lat: p.lat, lon: p.lon }, p.label);
                        setView((v) => ({ lon: p.lon, lat: p.lat, zoom: Math.max(v.zoom, 3) }));
                      }}
                      disabled={busy}
                    />
                  )}

                  <div
                    className={`relative ${mapOpen ? "min-h-0 flex-1" : reveal ? "h-80 lg:h-[min(56vh,520px)]" : "h-56 lg:h-[min(60vh,560px)]"}`}
                  >
                    <WorldMap
                      className="absolute inset-0 rounded-xl border border-line"
                      view={view}
                      onViewChange={setView}
                      pin={reveal ? null : draft}
                      onPick={reveal || busy ? undefined : (p) => pick(p)}
                      reveal={
                        reveal
                          ? {
                              answer: { lat: reveal.city.lat, lon: reveal.city.lon, label: reveal.city.name },
                              guess: reveal.guess,
                            }
                          : null
                      }
                      fitKey={reveal ? game.current.roundId : null}
                      label={reveal ? "Reveal map showing the answer and your guess" : "World map: place your guess"}
                    />
                    {!reveal && !mapOpen && (
                      <button
                        type="button"
                        onClick={openMap}
                        className="absolute inset-0 z-10 flex items-end justify-center rounded-xl bg-ink/5 pb-4 lg:hidden"
                      >
                        <span className="btn-primary pointer-events-none shadow">
                          {draft ? "Open map to adjust pin" : "Open map"}
                        </span>
                      </button>
                    )}
                  </div>

                  {!reveal ? (
                    <div className="panel flex flex-col gap-3 p-3">
                      <p className="tabular min-w-0 flex-1 text-sm" aria-live="off">
                        {draft ? (
                          <>
                            <span className="text-ink-soft">Your pin: </span>
                            <span className="font-semibold">{draft.label ?? fmtLatLon(draft)}</span>
                          </>
                        ) : (
                          <span className="text-ink-soft">No pin yet. Click the map or search for a city.</span>
                        )}
                      </p>
                      <div className="flex flex-wrap justify-end gap-2">
                        {draft && (
                          <button type="button" className="btn-ghost" onClick={() => setDraft(null)} disabled={busy}>
                            Clear pin
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setConfirmSkip(true)}
                          disabled={busy}
                        >
                          Skip round
                        </button>
                        <button
                          type="button"
                          className="btn-primary flex-1 sm:flex-none sm:px-6"
                          onClick={lock}
                          disabled={!draft || busy}
                          aria-disabled={!draft || busy}
                        >
                          {busy ? "Locking…" : "Lock guess"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <RevealCard game={game} onNext={next} busy={busy} />
                  )}

                  {reveal && (
                    <section className="panel p-4" aria-labelledby="explain-h">
                      <h2 id="explain-h" className="mb-2 font-bold">
                        What the clues showed
                      </h2>
                      <Explanation notes={reveal.explanation} prefs={prefs} />
                    </section>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {game && game.status !== "complete" && (
        <div
          hidden={mapOpen}
          className="sticky bottom-0 z-20 border-t border-line bg-panel/95 p-3 backdrop-blur lg:hidden"
        >
          {!reveal ? (
            <div className="flex gap-2">
              <button type="button" className="btn-secondary flex-1" onClick={openMap}>
                {draft ? "Adjust pin" : "Open map"}
              </button>
              <button type="button" className="btn-primary flex-1" onClick={lock} disabled={!draft || busy}>
                {busy ? "Locking…" : "Lock guess"}
              </button>
            </div>
          ) : (
            <button type="button" className="btn-primary w-full" onClick={next} disabled={busy}>
              {game.current.number >= game.totalRounds ? "See results" : "Next round"}
            </button>
          )}
        </div>
      )}

      <footer className="border-t border-line px-3 py-4 text-center text-xs text-ink-soft">
        Climate data: Open-Meteo / ERA5 (CC BY 4.0). Map and places: Natural Earth.{" "}
        <Link href="/about" className="underline">
          Sources and method
        </Link>
      </footer>

      <ConfirmDialog
        open={confirmSkip}
        title="Skip this round?"
        body="You'll see the answer and score 0 points for this round."
        confirmLabel="Skip round"
        onConfirm={skip}
        onCancel={() => setConfirmSkip(false)}
      />
    </div>
  );
}

function RevealCard({ game, onNext, busy }: { game: PublicGame; onNext: () => void; busy: boolean }) {
  const r = game.current.reveal!;
  const last = game.current.number >= game.totalRounds;
  const pct = Math.round((r.points / MAX_ROUND_POINTS) * 100);
  return (
    <section className="panel p-4" aria-labelledby="reveal-h">
      <p className="eyebrow">{r.skipped ? "Round skipped" : "The answer"}</p>
      <h2 id="reveal-h" className="text-2xl font-bold">
        {r.city.name}
        <span className="font-normal text-ink-soft">, {r.city.country}</span>
      </h2>
      <dl className="tabular mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-ink-soft">Distance</dt>
          <dd className="text-xl font-bold">{r.distanceKm === null ? "—" : formatDistanceKm(r.distanceKm)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-soft">Points</dt>
          <dd className="text-xl font-bold">
            {r.points.toLocaleString("en-US")}
            <span className="text-sm font-normal text-ink-soft"> / 5,000</span>
          </dd>
        </div>
      </dl>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <LegendGuess /> Your guess
        <LegendAnswer /> Answer
      </div>
      <button type="button" className="btn-primary mt-4 w-full" onClick={onNext} disabled={busy}>
        {busy ? "Loading…" : last ? "See results" : "Next round"}
      </button>
    </section>
  );
}

const LegendGuess = () => (
  <svg viewBox="0 0 20 24" className="h-4 w-4" aria-hidden="true">
    <path d="M10,24 C8,18 2,15 2,9 A8,8 0 1 1 18,9 C18,15 12,18 10,24 Z" fill="#14274e" />
  </svg>
);
const LegendAnswer = () => (
  <svg viewBox="0 0 20 20" className="ml-2 h-4 w-4" aria-hidden="true">
    <rect x="4" y="4" width="12" height="12" transform="rotate(45 10 10)" fill="#d9583c" />
  </svg>
);

function StateCard({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="panel mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-ink-soft">{body}</p>
      <div className="mt-5 flex justify-center gap-2">
        {children}
        <Link href="/" className="btn-secondary">
          Home
        </Link>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid animate-pulse gap-4 lg:grid-cols-[3fr_2fr]" role="status" aria-label="Loading game">
      <div className="flex flex-col gap-4">
        <div className="panel h-80" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="panel h-40" />
          <div className="panel h-40" />
        </div>
      </div>
      <div className="panel h-96" />
    </div>
  );
}
