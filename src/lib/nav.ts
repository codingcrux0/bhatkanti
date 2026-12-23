/** Turn-by-turn maths, shared by the route endpoint and the live guidance. */
import { km } from "./geo";
import type { LatLon } from "./types";

export type Step = { text: string; along: number; by?: "walk" | "bus" | "metro" };
/** `arrive` is set for timetabled routes, and `walks` are the parts of the line done on foot. */
export type Route = {
  line: [number, number][]; steps: Step[]; meters: number; minutes: number;
  arrive?: string; walks?: [number, number][][];
};

export type OsrmStep = { distance: number; name: string; ref?: string; maneuver: { type: string; modifier?: string; exit?: number } };

const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];

export function instruction({ name, ref, maneuver: { type, modifier = "", exit } }: OsrmStep): string {
  const road = name || ref || "";
  const onto = road ? ` onto ${road}` : "";
  if (type === "depart") return road ? `Head along ${road}` : "Start driving";
  if (type === "arrive") return "You have arrived";
  if (type === "roundabout" || type === "rotary") {
    return `At the roundabout, take ${exit && ORDINAL[exit - 1] ? `the ${ORDINAL[exit - 1]} exit` : "your exit"}${onto}`;
  }
  if (modifier === "uturn") return `Make a U-turn${onto}`;
  const side = modifier.includes("left") ? "left" : modifier.includes("right") ? "right" : "";
  if (!side) return `Continue straight${onto}`;
  if (type === "fork" || modifier.startsWith("slight")) return `Keep ${side}${onto}`;
  if (type === "off ramp") return `Take the exit on the ${side}${onto}`;
  return `Turn ${modifier.startsWith("sharp") ? "sharp " : ""}${side}${onto}`;
}

/** Metres between two points of the line. */
const metres = (a: LatLon, b: LatLon) => km(a, b) * 1000;
const point = ([lon, lat]: [number, number]): LatLon => ({ lat, lon });

/** Where on the route a position is: metres travelled, metres left, and metres away from the line. */
export function progress(line: [number, number][], at: LatLon) {
  const flat = Math.cos((at.lat * Math.PI) / 180);
  let best = { off: Infinity, along: 0 };
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const a = point(line[i - 1]);
    const b = point(line[i]);
    const length = metres(a, b);
    const dx = (b.lon - a.lon) * flat;
    const dy = b.lat - a.lat;
    const t = Math.max(0, Math.min(1, ((at.lon - a.lon) * flat * dx + (at.lat - a.lat) * dy) / (dx * dx + dy * dy || 1)));
    const off = metres(at, { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
    if (off < best.off) best = { off, along: total + length * t };
    total += length;
  }
  return { ...best, left: Math.max(0, total - best.along), total };
}

export const distance = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
