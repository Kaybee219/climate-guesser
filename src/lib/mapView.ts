/**
 * Map view math for a rotating equirectangular projection.
 *
 * Horizontal panning rotates the globe (lambda) instead of translating it, so
 * the map wraps seamlessly across the antimeridian and every screen point
 * inverts to a longitude in [-180, 180).
 */
import { geoBounds, geoEquirectangular, type GeoProjection } from "d3-geo";
import { normalizeLon, type LatLon } from "./geo";

export interface MapView {
  lon: number;
  lat: number;
  zoom: number;
}

export interface Size {
  w: number;
  h: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 12;
export const DEFAULT_VIEW: MapView = { lon: 10, lat: 15, zoom: 1 };

const DEG = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function baseScale({ w, h }: Size) {
  return Math.max(w / (2 * Math.PI), h / Math.PI);
}

/** Clamp latitude so the view never shows space beyond the poles. */
export function clampView(v: MapView, size: Size): MapView {
  const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
  const k = baseScale(size) * zoom;
  const halfH = (size.h / 2 / k) * DEG;
  const maxLat = Math.max(0, 90 - halfH);
  return { lon: normalizeLon(v.lon), lat: clamp(v.lat, -maxLat, maxLat), zoom };
}

export function makeProjection(v: MapView, size: Size): GeoProjection {
  const c = clampView(v, size);
  return geoEquirectangular()
    .rotate([-c.lon, 0])
    .center([0, c.lat])
    .scale(baseScale(size) * c.zoom)
    .translate([size.w / 2, size.h / 2])
    .precision(0.3);
}

/** Geographic point under a screen point, or null if off the globe. */
export function screenToLatLon(v: MapView, size: Size, x: number, y: number): LatLon | null {
  const p = makeProjection(v, size).invert?.([x, y]);
  if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
  if (p[1] > 90 || p[1] < -90) return null;
  return { lat: p[1], lon: normalizeLon(p[0]) };
}

export function panBy(v: MapView, size: Size, dx: number, dy: number): MapView {
  const k = baseScale(size) * clampView(v, size).zoom;
  return clampView({ ...v, lon: v.lon - (dx / k) * DEG, lat: v.lat + (dy / k) * DEG }, size);
}

/** Zoom keeping the geographic point under (x, y) fixed on screen. */
export function zoomAt(v: MapView, size: Size, factor: number, x = size.w / 2, y = size.h / 2): MapView {
  const cur = clampView(v, size);
  const zoom = clamp(cur.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const anchor = screenToLatLon(cur, size, x, y);
  if (!anchor) return clampView({ ...cur, zoom }, size);
  const k = baseScale(size) * zoom;
  return clampView(
    {
      zoom,
      lon: anchor.lon - ((x - size.w / 2) / k) * DEG,
      lat: anchor.lat + ((y - size.h / 2) / k) * DEG,
    },
    size,
  );
}

/** View that frames both points, taking the short way across the antimeridian. */
export function fitPoints(a: LatLon, b: LatLon | null, size: Size, padding = 0.6): MapView {
  if (!b) return clampView({ lon: a.lon, lat: a.lat, zoom: 3 }, size);
  const [[west, south], [east, north]] = geoBounds({
    type: "LineString",
    coordinates: [
      [a.lon, a.lat],
      [b.lon, b.lat],
    ],
  });
  let spanLon = east - west;
  if (spanLon < 0) spanLon += 360;
  const spanLat = Math.max(north - south, 0.01);
  const base = baseScale(size);
  const kx = (size.w * padding) / Math.max(spanLon / DEG, 1e-6);
  const ky = (size.h * padding) / Math.max(spanLat / DEG, 1e-6);
  const zoom = clamp(Math.min(kx, ky) / base, MIN_ZOOM, 6);
  return clampView({ lon: west + spanLon / 2, lat: (north + south) / 2, zoom }, size);
}
