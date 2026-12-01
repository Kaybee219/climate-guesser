"use client";
import { geoGraticule10, geoPath } from "d3-geo";
import type { FeatureCollection, MultiLineString } from "geojson";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { feature, mesh } from "topojson-client";
import type { Topology } from "topojson-specification";
import type { LatLon } from "@/lib/geo";
import {
  clampView,
  DEFAULT_VIEW,
  fitPoints,
  makeProjection,
  type MapView,
  panBy,
  screenToLatLon,
  type Size,
  zoomAt,
} from "@/lib/mapView";

interface Basemap {
  land: FeatureCollection;
  borders: MultiLineString;
}

let basemapPromise: Promise<Basemap> | null = null;
function loadBasemap(): Promise<Basemap> {
  basemapPromise ??= fetch("/data/countries-110m.json")
    .then((r) => {
      if (!r.ok) throw new Error(`Basemap HTTP ${r.status}`);
      return r.json() as Promise<Topology>;
    })
    .then((topo) => {
      const obj = topo.objects.countries;
      return {
        land: feature(topo, obj) as unknown as FeatureCollection,
        borders: mesh(topo, obj as never, (a, b) => a !== b) as MultiLineString,
      };
    })
    .catch((e) => {
      basemapPromise = null;
      throw e;
    });
  return basemapPromise;
}

export interface RevealMarks {
  answer: LatLon & { label: string };
  guess: LatLon | null;
}

interface Props {
  view: MapView;
  onViewChange: (v: MapView) => void;
  pin: LatLon | null;
  onPick?: (p: LatLon) => void;
  reveal?: RevealMarks | null;
  /** When this key changes (and reveal marks exist), frame both pins. */
  fitKey?: string | null;
  label: string;
  className?: string;
}

const DRAG_THRESHOLD = 6;

export function WorldMap({ view, onViewChange, pin, onPick, reveal, fitKey, label, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [basemap, setBasemap] = useState<Basemap | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [live, setLive] = useState<MapView>(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, pinchDist: 0, multi: false });
  const liveRef = useRef(live);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);

  // Accept external view changes (fit-to-reveal, search selection, reset).
  const [prevView, setPrevView] = useState(view);
  if (view !== prevView) {
    setPrevView(view);
    setLive(view);
  }

  // Frame answer + guess once per reveal; return to the shared view afterwards.
  const [fittedKey, setFittedKey] = useState<string | null>(null);
  if (fitKey && reveal && size.w > 0 && fitKey !== fittedKey) {
    setFittedKey(fitKey);
    setLive(fitPoints(reveal.answer, reveal.guess, size));
  } else if (!fitKey && fittedKey) {
    setFittedKey(null);
    setLive(view);
  }

  useEffect(() => {
    let alive = true;
    loadBasemap().then(
      (b) => alive && setBasemap(b),
      () => alive && setLoadError(true),
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commit = useCallback(
    (v: MapView) => {
      setLive(v);
      onViewChange(v);
    },
    [onViewChange],
  );

  // Wheel zoom needs a non-passive listener to stop page scroll.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || size.w === 0) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      commit(zoomAt(liveRef.current, size, factor, e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [size, commit]);

  const projection = useMemo(() => (size.w ? makeProjection(live, size) : null), [live, size]);
  const path = useMemo(() => (projection ? geoPath(projection) : null), [projection]);
  const graticule = useMemo(() => geoGraticule10(), []);

  const local = (e: React.PointerEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) gesture.current = { moved: 0, pinchDist: 0, multi: false };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.current.multi = true;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !size.w) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.pinchDist > 0) {
        setLive((v) => zoomAt(v, size, d / gesture.current.pinchDist, (a.x + b.x) / 2, (a.y + b.y) / 2));
      }
      gesture.current.pinchDist = d;
      gesture.current.moved += DRAG_THRESHOLD;
      return;
    }
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    gesture.current.moved += Math.hypot(dx, dy);
    if (gesture.current.moved > DRAG_THRESHOLD) setLive((v) => panBy(v, size, dx, dy));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) return;
    // A release that ends a drag or pinch is not a click.
    if (g.moved <= DRAG_THRESHOLD && !g.multi && onPick) {
      const ll = screenToLatLon(liveRef.current, size, p.x, p.y);
      if (ll) onPick(ll);
    }
    onViewChange(liveRef.current);
  };

  const onPointerCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) onViewChange(liveRef.current);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!size.w) return;
    const step = Math.min(size.w, size.h) * 0.15;
    const map: Record<string, () => MapView> = {
      ArrowLeft: () => panBy(live, size, step, 0),
      ArrowRight: () => panBy(live, size, -step, 0),
      ArrowUp: () => panBy(live, size, 0, step),
      ArrowDown: () => panBy(live, size, 0, -step),
      "+": () => zoomAt(live, size, 1.5),
      "=": () => zoomAt(live, size, 1.5),
      "-": () => zoomAt(live, size, 1 / 1.5),
      _: () => zoomAt(live, size, 1 / 1.5),
    };
    if (map[e.key]) {
      e.preventDefault();
      commit(map[e.key]());
    } else if ((e.key === "Enter" || e.key === " ") && onPick) {
      e.preventDefault();
      const ll = screenToLatLon(live, size, size.w / 2, size.h / 2);
      if (ll) onPick(ll);
    }
  };

  const project = (p: LatLon | null | undefined) => {
    if (!p || !projection) return null;
    const xy = projection([p.lon, p.lat]);
    if (!xy || xy[0] < -20 || xy[0] > size.w + 20 || xy[1] < -20 || xy[1] > size.h + 20) return null;
    return xy;
  };

  const pinXY = project(pin);
  const ansXY = project(reveal?.answer);
  const guessXY = project(reveal?.guess);
  const arc =
    reveal?.guess && path
      ? path({
          type: "LineString",
          coordinates: [
            [reveal.guess.lon, reveal.guess.lat],
            [reveal.answer.lon, reveal.answer.lat],
          ],
        })
      : null;

  return (
    <div className={`overflow-hidden bg-sea ${className ?? "relative"}`}>
      <div
        ref={wrapRef}
        className="group absolute inset-0 touch-none select-none outline-none focus-visible:ring-4 focus-visible:ring-focus focus-visible:ring-inset"
        style={{ cursor: onPick ? "crosshair" : "grab" }}
        tabIndex={0}
        role="application"
        aria-roledescription="map"
        aria-label={label}
        aria-describedby="map-help"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        {size.w > 0 && path && (
          <svg width={size.w} height={size.h} className="block" aria-hidden="true">
            <path d={path(graticule) ?? ""} fill="none" stroke="#14274e" strokeOpacity={0.08} />
            {basemap && (
              <>
                <path d={path(basemap.land) ?? ""} fill="#9dc2b9" />
                <path d={path(basemap.borders) ?? ""} fill="none" stroke="#f6f1e6" strokeWidth={0.7} />
              </>
            )}
            {arc && <path d={arc} fill="none" stroke="#14274e" strokeWidth={2.5} strokeDasharray="7 5" />}
            {pinXY && !reveal && <GuessPin x={pinXY[0]} y={pinXY[1]} label="Your guess" />}
            {guessXY && <GuessPin x={guessXY[0]} y={guessXY[1]} label="Your guess" />}
            {ansXY && reveal && <AnswerPin x={ansXY[0]} y={ansXY[1]} label={reveal.answer.label} />}
          </svg>
        )}
        {/* Keyboard crosshair: Enter places a pin here. */}
        {onPick && (
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 hidden h-8 w-8 -translate-x-1/2 -translate-y-1/2 group-focus-visible:block"
            aria-hidden="true"
          >
            <div className="absolute top-1/2 left-0 h-0.5 w-full -translate-y-1/2 bg-ink" />
            <div className="absolute top-0 left-1/2 h-full w-0.5 -translate-x-1/2 bg-ink" />
          </div>
        )}
      </div>
      {!basemap && (
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-ink-soft"
          role="status"
        >
          {loadError ? "The map could not load. Use city search, or reload the page." : "Loading map…"}
        </div>
      )}
      <p id="map-help" className="sr-only">
        Drag or use arrow keys to pan, plus and minus to zoom.
        {onPick ? " Click or tap to place your pin, or press Enter to pin the centre of the map." : ""}
      </p>
      <div className="absolute right-2 bottom-2 flex flex-col gap-1">
        <MapButton label="Zoom in" onClick={() => size.w && commit(zoomAt(live, size, 1.6))}>
          +
        </MapButton>
        <MapButton label="Zoom out" onClick={() => size.w && commit(zoomAt(live, size, 1 / 1.6))}>
          −
        </MapButton>
        <MapButton label="Reset map view" onClick={() => size.w && commit(clampView(DEFAULT_VIEW, size))}>
          ⟲
        </MapButton>
      </div>
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-11 w-11 place-items-center rounded-lg border border-line bg-panel text-lg font-bold text-ink shadow-sm hover:bg-white"
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

/** Guess: round ink pin with a white core. */
function GuessPin({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <path
        d="M0,0 C-3,-8 -10,-12 -10,-20 A10,10 0 1 1 10,-20 C10,-12 3,-8 0,0 Z"
        fill="#14274e"
        stroke="#fff"
        strokeWidth={1.5}
      />
      <circle cx={0} cy={-20} r={4} fill="#fff" />
      <PinLabel y={-38} text={label} />
    </g>
  );
}

/** Answer: coral diamond with a star-like core, distinct in shape from the guess pin. */
function AnswerPin({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <rect
        x={-9}
        y={-9}
        width={18}
        height={18}
        transform="rotate(45)"
        fill="#d9583c"
        stroke="#14274e"
        strokeWidth={2}
      />
      <circle r={3} fill="#fff" />
      {/* Label below so it never collides with the guess label above its pin. */}
      <PinLabel y={26} text={label} />
    </g>
  );
}

function PinLabel({ y, text }: { y: number; text: string }) {
  const w = text.length * 7 + 14;
  return (
    <g transform={`translate(0,${y})`}>
      <rect x={-w / 2} y={-11} width={w} height={20} rx={5} fill="#fffcf6" stroke="#14274e" strokeOpacity={0.25} />
      <text textAnchor="middle" dominantBaseline="middle" y={0} fontSize={12} fontWeight={600} fill="#14274e">
        {text}
      </text>
    </g>
  );
}
