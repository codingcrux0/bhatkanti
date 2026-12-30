import { km } from "./geo";
import { instruction, type OsrmStep, type Route } from "./nav";
import { trafficFactor } from "./traffic";
import { MODE } from "./modes";
import { nowInPune, toMinutes, weekday } from "./time";
import type { LatLon, RoadMode } from "./types";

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

/** One road line per consecutive pair of points as [lon, lat], falling back to straight segments. */
export async function getLegLines(points: LatLon[]): Promise<[number, number][][]> {
  if (points.length < 2) return [];
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${coords(points)}?overview=false&geometries=geojson&steps=true`, {
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    if (data.code !== "Ok") throw new Error(data.code);
    type Step = { geometry: { coordinates: [number, number][] } };
    // Each step starts on the point where the one before it ended.
    return data.routes[0].legs.map((leg: { steps: Step[] }) =>
      leg.steps.flatMap((s, i) => s.geometry.coordinates.slice(i ? 1 : 0)),
    );
  } catch {
    return points.slice(1).map((to, i) => [[points[i].lon, points[i].lat], [to.lon, to.lat]]);
  }
}

/** A drivable route with its turns, or null when the router cannot give one. */
export async function getRoute(from: LatLon, to: LatLon, mode: RoadMode): Promise<Route | null> {
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${coords([from, to])}?overview=full&geometries=geojson&steps=true`, {
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    if (data.code !== "Ok") return null;
    const { geometry, distance, duration, legs } = data.routes[0];
    let along = 0;
    const steps = (legs[0].steps as OsrmStep[]).map((s) => {
      const step = { text: instruction(s), along };
      along += s.distance;
      return step;
    });
    const now = nowInPune();
    const slow = 1 + (trafficFactor(toMinutes(now.time), weekday(now.date) >= 5) - 1) * MODE[mode].traffic;
    return { line: geometry.coordinates, steps, meters: distance, minutes: (duration / 60) * MODE[mode].speed * slow };
  } catch {
    return null;
  }
}
