/** Live traffic for single legs. Used only when TOMTOM_API_KEY is set. */
import type { LatLon, RoadMode } from "./types";

const cache = new Map<string, { at: number; minutes: number }>();
const TTL = 3 * 60_000;

export const liveTrafficEnabled = () => Boolean(process.env.TOMTOM_API_KEY);

export async function liveMinutes(a: LatLon, b: LatLon, departAt: Date, mode: RoadMode): Promise<number | null> {
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return null;
  // The API rejects departure times in the past.
  const when = departAt.getTime() > Date.now() + 60_000 ? departAt.toISOString() : "now";
  const id = `${a.lat},${a.lon}:${b.lat},${b.lon}|${when.slice(0, 15)}|${mode}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.minutes;
  try {
    const url = new URL(`https://api.tomtom.com/routing/1/calculateRoute/${a.lat},${a.lon}:${b.lat},${b.lon}/json`);
    url.search = new URLSearchParams({
      key,
      traffic: "true",
      departAt: when,
      travelMode: mode === "bike" ? "motorcycle" : "car",
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return null;
    const seconds = (await res.json()).routes?.[0]?.summary?.travelTimeInSeconds;
    if (typeof seconds !== "number") return null;
    if (cache.size > 500) cache.clear();
    cache.set(id, { at: Date.now(), minutes: seconds / 60 });
    return seconds / 60;
  } catch {
    return null;
  }
}
