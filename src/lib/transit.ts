/** Earliest-arrival search over bus and metro timetables (RAPTOR), with walking at both ends. */
import data from "@data/transit.json";
import { km } from "./geo";
import { progress } from "./nav";
import type { LatLon } from "./types";

export type Network = {
  /** [name, lat, lon] */
  stops: [string, number, number][];
  /** s: stops in order, t: minutes from the first stop, d: departures from the first stop, p: track as [lon, lat] */
  patterns: { m: string; n: string; h: string; s: number[]; t: number[]; d: number[]; p: number[][] }[];
};

export type Ride = {
  mode: "walk" | "bus" | "metro";
  line: string;
  toward: string;
  from: string;
  to: string;
  stops: number;
  depart: number;
  arrive: number;
  meters: number;
  path: [number, number][];
};
export type Journey = { minutes: number; legs: Ride[] };

const WALK_METRES_PER_MINUTE = 80;
const DETOUR = 1.3;
const BOARD_MINUTES = 2;
const ACCESS_KM = { bus: 1.2, metro: 2 };
const TRANSFER_KM = 0.35;
const DIRECT_WALK_KM = 2.5;
const MAX_RIDES = 3;
/** A later bus or another change has to save at least this much to be worth it. */
const WORTH_A_CHANGE = 6;
const LONGEST_JOURNEY = 180;

type Label = { time: number; stop: number; prev: Label | null; ride?: { pattern: number; from: number; to: number; depart: number } };

const walkMinutes = (distance: number) => (distance * 1000 * DETOUR) / WALK_METRES_PER_MINUTE;
const at = ([, lat, lon]: Network["stops"][number]): LatLon => ({ lat, lon });

export function createTransit({ stops, patterns }: Network) {
  const calls: [number, number][][] = stops.map(() => []);
  const metro = new Set<number>();
  patterns.forEach((p, i) => p.s.forEach((stop, position) => {
    calls[stop].push([i, position]);
    if (p.m === "metro") metro.add(stop);
  }));

  // Stops in roughly 2 km squares, so nearby ones are found without scanning the city.
  const CELL = 0.02;
  const grid = new Map<string, number[]>();
  stops.forEach(([, lat, lon], i) => {
    const key = `${Math.floor(lat / CELL)},${Math.floor(lon / CELL)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key)!.push(i);
  });
  function near(point: LatLon, radius: (stop: number) => number) {
    const found: [number, number][] = [];
    const y = Math.floor(point.lat / CELL);
    const x = Math.floor(point.lon / CELL);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const i of grid.get(`${y + dy},${x + dx}`) ?? []) {
          const d = km(point, at(stops[i]));
          if (d <= radius(i)) found.push([i, d]);
        }
      }
    }
    return found;
  }
  const accessible = (point: LatLon) => near(point, (i) => (metro.has(i) ? ACCESS_KM.metro : ACCESS_KM.bus));

  const transfers: [number, number][][] = [];
  const footpaths = (stop: number) => (transfers[stop] ??= near(at(stops[stop]), () => TRANSFER_KM).filter(([i]) => i !== stop));

  /** For each number of rides, the earliest way to every stop reached. */
  function search(from: LatLon, depart: number) {
    const best = new Map<number, number>();
    let previous = new Map<number, Label>();
    for (const [stop, d] of accessible(from)) {
      const time = depart + walkMinutes(d);
      previous.set(stop, { time, stop, prev: null });
      best.set(stop, time);
    }
    const rounds: Map<number, Label>[] = [];

    for (let round = 0; round < MAX_RIDES && previous.size; round++) {
      const current = new Map<number, Label>();
      const reach = (label: Label) => {
        if (label.time >= (best.get(label.stop) ?? Infinity) || label.time > depart + LONGEST_JOURNEY) return;
        best.set(label.stop, label.time);
        current.set(label.stop, label);
      };

      const boardAt = new Map<number, number>();
      for (const stop of previous.keys()) {
        for (const [pattern, position] of calls[stop]) {
          if (position < (boardAt.get(pattern) ?? Infinity)) boardAt.set(pattern, position);
        }
      }
      for (const [index, first] of boardAt) {
        const { s, t, d } = patterns[index];
        let trip = Infinity;
        let boarded = 0;
        let prev: Label | null = null;
        for (let i = first; i < s.length; i++) {
          if (prev && trip < Infinity) {
            reach({ time: trip + t[i], stop: s[i], prev, ride: { pattern: index, from: boarded, to: i, depart: trip + t[boarded] } });
          }
          // An earlier departure may be catchable from here.
          const waiting = previous.get(s[i]);
          if (!waiting) continue;
          const ready = waiting.time + BOARD_MINUTES;
          const next = d.find((start) => start + t[i] >= ready);
          if (next !== undefined && next < trip) [trip, boarded, prev] = [next, i, waiting];
        }
      }
      for (const label of [...current.values()]) {
        for (const [stop, d] of footpaths(label.stop)) reach({ time: label.time + walkMinutes(d), stop, prev: label });
      }
      rounds.push(current);
      previous = current;
    }
    return rounds;
  }

  function path(pattern: Network["patterns"][number], from: number, to: number): [number, number][] {
    const line = pattern.p as [number, number][];
    const ends = [from, to].map((i) => at(stops[pattern.s[i]]));
    const a = progress(line, ends[0]).along;
    const b = progress(line, ends[1]).along;
    const through = pattern.s.slice(from, to + 1).map((i): [number, number] => [stops[i][2], stops[i][1]]);
    // A looping or missing track is replaced by the line through the stops.
    if (line.length < 2 || b <= a) return through;
    let along = 0;
    const inside = line.filter((point, i) => {
      if (i) along += km({ lat: line[i - 1][1], lon: line[i - 1][0] }, { lat: point[1], lon: point[0] }) * 1000;
      return along > a && along < b;
    });
    return [through[0], ...inside, through.at(-1)!];
  }

  const length = (line: [number, number][]) =>
    line.reduce((sum, p, i) => (i ? sum + km({ lat: line[i - 1][1], lon: line[i - 1][0] }, { lat: p[1], lon: p[0] }) * 1000 : 0), 0);

  function walk(from: LatLon, to: LatLon, fromName: string, toName: string, depart: number, distance = km(from, to)): Ride {
    return {
      mode: "walk", line: "", toward: "", from: fromName, to: toName, stops: 0,
      depart, arrive: depart + walkMinutes(distance), meters: distance * 1000 * DETOUR,
      path: [[from.lon, from.lat], [to.lon, to.lat]],
    };
  }

  const name = (stop: number) => stops[stop][0].replace(/ metro$/, " metro station");

  function unwind(last: Label, from: LatLon, to: LatLon, depart: number): Ride[] {
    const chain: Label[] = [];
    for (let l: Label | null = last; l; l = l.prev) chain.unshift(l);
    const legs: Ride[] = [];
    for (const label of chain) {
      if (label.ride) {
        const pattern = patterns[label.ride.pattern];
        const line = path(pattern, label.ride.from, label.ride.to);
        legs.push({
          mode: pattern.m === "metro" ? "metro" : "bus", line: pattern.n, toward: pattern.h,
          from: name(pattern.s[label.ride.from]), to: name(label.stop), stops: label.ride.to - label.ride.from,
          depart: label.ride.depart, arrive: label.time, meters: length(line), path: line,
        });
      } else if (label.prev) {
        const a = label.prev.stop;
        legs.push(walk(at(stops[a]), at(stops[label.stop]), name(a), name(label.stop), label.prev.time));
      } else {
        legs.push(walk(from, at(stops[label.stop]), "", name(label.stop), depart));
      }
    }
    const end = stops[last.stop];
    legs.push(walk(at(end), to, name(last.stop), "", last.time));
    return legs.filter((l) => l.mode !== "walk" || l.meters > 30);
  }

  /** The way from one point to each of several, leaving at `depart` minutes. Null when nothing runs. */
  return function journeys(from: LatLon, targets: LatLon[], depart: number): (Journey | null)[] {
    const rounds = search(from, depart);
    return targets.map((to) => {
      const access = accessible(to);
      let choice: { label: Label; arrive: number } | null = null;
      for (const round of rounds) {
        let fastest: { label: Label; arrive: number } | null = null;
        for (const [stop, d] of access) {
          const label = round.get(stop);
          if (!label) continue;
          const arrive = label.time + walkMinutes(d);
          if (!fastest || arrive < fastest.arrive) fastest = { label, arrive };
        }
        if (fastest && (!choice || fastest.arrive <= choice.arrive - WORTH_A_CHANGE)) choice = fastest;
      }
      const direct = km(from, to);
      if (direct <= DIRECT_WALK_KM && (!choice || depart + walkMinutes(direct) <= choice.arrive + 5)) {
        return { minutes: walkMinutes(direct), legs: [walk(from, to, "", "", depart, direct)] };
      }
      return choice && { minutes: choice.arrive - depart, legs: unwind(choice.label, from, to, depart) };
    });
  };
}

export const journeys = createTransit(data as unknown as Network);

const lineName = (r: Ride) => (r.mode === "metro" ? r.line : `Bus ${r.line}`);

/** One line such as "Walk 4 min → Bus 101 → Aqua Line". */
export function summary(journey: Journey) {
  const rides = journey.legs.filter((l) => l.mode !== "walk");
  if (!rides.length) return "Walk";
  const first = journey.legs[0];
  const walk = first.mode === "walk" ? [`Walk ${Math.max(1, Math.round(first.arrive - first.depart))} min`] : [];
  return [...walk, ...rides.map(lineName)].join(" → ");
}
