/**
 * Estimated traffic. These are hand-set multipliers on free-flow driving time,
 * not measurements. Live traffic (see tomtom.ts) overrides them when configured.
 */
import { km } from "./geo";
import { MODE } from "./modes";
import type { LatLon, RoadMode, TrafficLevel } from "./types";

// One value per hour, 00:00 to 23:00. Values between hours are interpolated.
const WEEKDAY = [1.05, 1.0, 1.0, 1.0, 1.0, 1.05, 1.15, 1.35, 1.65, 1.95, 1.85, 1.6, 1.5, 1.55, 1.5, 1.5, 1.65, 1.95, 2.15, 2.05, 1.75, 1.45, 1.25, 1.1];
const WEEKEND = [1.05, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.1, 1.2, 1.3, 1.45, 1.6, 1.65, 1.6, 1.5, 1.5, 1.6, 1.8, 1.95, 1.95, 1.75, 1.5, 1.25, 1.1];

export function trafficFactor(minute: number, weekend: boolean) {
  const table = weekend ? WEEKEND : WEEKDAY;
  const t = (((minute % 1440) + 1440) % 1440) / 60;
  const h = Math.floor(t);
  return table[h] + (table[(h + 1) % 24] - table[h]) * (t - h);
}

type Zone = LatLon & { name: string; radiusKm: number; extra: number };

export const ZONES: Zone[] = [
  { name: "Hinjewadi IT Park", lat: 18.5913, lon: 73.7389, radiusKm: 2.5, extra: 0.35 },
  { name: "Wakad bridge and highway", lat: 18.5985, lon: 73.7625, radiusKm: 1.2, extra: 0.25 },
  { name: "Katraj chowk", lat: 18.4575, lon: 73.8677, radiusKm: 1.2, extra: 0.25 },
  { name: "Navale bridge", lat: 18.4627, lon: 73.8204, radiusKm: 1.2, extra: 0.2 },
  { name: "Chandani Chowk", lat: 18.5074, lon: 73.7792, radiusKm: 1.0, extra: 0.15 },
  { name: "Swargate", lat: 18.5018, lon: 73.8636, radiusKm: 0.9, extra: 0.2 },
  { name: "University Road junction", lat: 18.5388, lon: 73.8314, radiusKm: 1.0, extra: 0.2 },
  { name: "Old city peths", lat: 18.5167, lon: 73.8562, radiusKm: 1.1, extra: 0.25 },
  { name: "Hadapsar", lat: 18.5005, lon: 73.9265, radiusKm: 1.5, extra: 0.2 },
  { name: "Nagar Road at Viman Nagar", lat: 18.5606, lon: 73.9159, radiusKm: 1.5, extra: 0.2 },
];

/** How busy a leg is, from its travel time divided by its free-flow time. */
export const trafficLevel = (ratio: number): TrafficLevel => (ratio < 1.35 ? "clear" : ratio < 1.75 ? "slow" : "heavy");

/** Bottlenecks within reach of the straight line between two points. */
export function zonesOnLeg(a: LatLon, b: LatLon): Zone[] {
  const steps = Math.max(1, Math.ceil(km(a, b) / 0.5));
  return ZONES.filter((z) => {
    for (let i = 0; i <= steps; i++) {
      const p = { lat: a.lat + ((b.lat - a.lat) * i) / steps, lon: a.lon + ((b.lon - a.lon) * i) / steps };
      if (km(p, z) <= z.radiusKm) return true;
    }
    return false;
  });
}

/** Zone penalties only bite when the city is already busy. */
export const zoneMultiplier = (extra: number, minute: number, weekend: boolean) =>
  1 + extra * Math.min(1, Math.max(0, trafficFactor(minute, weekend) - 1.2) / 0.6);

/** How much slower than free flow the road is at this minute. */
export const congestion = (extra: number, minute: number, weekend: boolean) =>
  trafficFactor(minute, weekend) * zoneMultiplier(extra, minute, weekend);

// Traffic is held steady for this long, then read again.
const STEP = 5;

/**
 * Estimated driving minutes for a leg that takes `free` minutes on an empty road, leaving at `minute`.
 * Traffic changes while driving, so leaving later can never get you there earlier.
 */
export function driveMinutes(free: number, extra: number, minute: number, weekend: boolean, mode: RoadMode) {
  let left = free * MODE[mode].speed;
  let time = minute;
  while (left > 1e-9) {
    const end = (Math.floor(time / STEP + 1e-9) + 1) * STEP;
    const slow = 1 + (congestion(extra, end - STEP / 2, weekend) - 1) * MODE[mode].traffic;
    const covered = (end - time) / slow;
    time = covered >= left ? time + left * slow : end;
    left -= covered;
  }
  return time - minute;
}
