import { km } from "./geo";
import type { LatLon } from "./types";

const OSRM = process.env.OSRM_URL ?? "http://127.0.0.1:5050";
const coords = (points: LatLon[]) => points.map((p) => `${p.lon},${p.lat}`).join(";");

/** Free-flow driving minutes and km between every pair of points. */
export type Matrix = { minutes: number[][]; km: number[][]; source: "roads" | "straight-line" };

export function straightLineMatrix(points: LatLon[]): Matrix {
  const dist = points.map((a) => points.map((b) => km(a, b) * 1.35));
  return { km: dist, minutes: dist.map((row) => row.map((d) => (d / 30) * 60)), source: "straight-line" };
}

export async function getMatrix(points: LatLon[]): Promise<Matrix> {
  // Nothing to travel between, so there is no need to ask the router.
  if (points.length < 2) return { minutes: [[0]], km: [[0]], source: "roads" };
  try {
    const res = await fetch(`${OSRM}/table/v1/driving/${coords(points)}?annotations=duration,distance`, {
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    if (data.code !== "Ok") throw new Error(data.code);
    const clean = (m: (number | null)[][], per: number) =>
      m.map((row) => row.map((v) => {
        if (v === null) throw new Error("unreachable point");
        return v / per;
      }));
    return { minutes: clean(data.durations, 60), km: clean(data.distances, 1000), source: "roads" };
  } catch {
    return straightLineMatrix(points);
  }
}

/** Road line through the points as [lon, lat], falling back to straight segments. */
export async function getGeometry(points: LatLon[]): Promise<[number, number][]> {
  if (points.length < 2) return [];
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${coords(points)}?overview=full&geometries=geojson`, {
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    if (data.code !== "Ok") throw new Error(data.code);
    return data.routes[0].geometry.coordinates;
  } catch {
    return points.map((p) => [p.lon, p.lat]);
  }
}
