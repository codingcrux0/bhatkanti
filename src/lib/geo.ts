import type { LatLon } from "./types";

export const BOUNDS = { minLat: 18.3, maxLat: 18.85, minLon: 73.55, maxLon: 74.05 };

export const inBounds = (p: LatLon) =>
  p.lat >= BOUNDS.minLat && p.lat <= BOUNDS.maxLat && p.lon >= BOUNDS.minLon && p.lon <= BOUNDS.maxLon;

export function km(a: LatLon, b: LatLon) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
