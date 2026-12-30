import { MODE } from "./modes";
import { FOOD } from "./data";
import { km } from "./geo";
import { openStatus, parseHours, type Interval } from "./hours";
import { optimise, simulate, type Group, type Node, type Problem } from "./optimizer";
import { getLegLines, getMatrix, type Matrix } from "./routing";
import { findPlace } from "./search";
import { toClock, toMinutes, weekday } from "./time";
import { journeys, summary, type Journey } from "./transit";
import { liveMinutes, liveTrafficEnabled } from "./tomtom";
import { trafficFactor, trafficLevel, zoneMultiplier, zonesOnLeg } from "./traffic";
import type { Food, LatLon, Meal, Mode, Plan, PlanRequest, RoadMode, Visit } from "./types";
import { rainByHour } from "./weather";

export const MEALS: Record<Meal, { window: Interval; minutes: number }> = {
  breakfast: { window: [450, 630], minutes: 30 },
  lunch: { window: [720, 870], minutes: 50 },
  snack: { window: [960, 1080], minutes: 25 },
  dinner: { window: [1140, 1290], minutes: 60 },
};

const PACE = { relaxed: 1.3, normal: 1, packed: 0.75 };
const CANDIDATES_PER_MEAL = 6;
const UNKNOWN_FOOD_HOURS: Interval[] = [[480, 1380]];
// Timetables are searched once per starting point and slot of this many minutes.
const TRANSIT_SLOT = 20;

type Point = LatLon & {
  id: string;
  name: string;
  area: string;
  kind: "place" | "meal";
  meal?: Meal;
  hours: string | null;
  hoursVerified: boolean;
  outdoor: boolean;
};

/** A few food places close to where the day is already going. */
export function mealCandidates(meal: Meal, anchors: LatLon[], veg: boolean, day: number, taken: Set<string>): Food[] {
  const { window } = MEALS[meal];
  const open = FOOD.filter(
    (f) => !taken.has(f.id) && (!veg || f.veg) && openStatus(f.hours, day, (window[0] + window[1]) / 2) !== "closed",
  );
  // The closest spot to each stop, then the next closest, so every part of the day has a choice.
  const ranked = anchors.map((a) =>
    open
      .map((f) => ({ f, d: km(a, f) + (f.hours ? 0 : 0.3) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, CANDIDATES_PER_MEAL),
  );
  const picked = new Map<string, Food>();
  for (let rank = 0; rank < CANDIDATES_PER_MEAL; rank++) {
    for (const list of ranked) {
      if (picked.size < CANDIDATES_PER_MEAL && list[rank]) picked.set(list[rank].f.id, list[rank].f);
    }
  }
  return [...picked.values()];
}

export async function buildPlan(request: PlanRequest): Promise<Plan> {
  const day = weekday(request.date);
  const weekend = day >= 5;
  const departAt = toMinutes(request.startTime);
  const deadline = toMinutes(request.endTime);
  const mode: Mode = request.mode;
  const road: RoadMode = mode === "transit" ? "auto" : mode;

  const points: Point[] = [];
  const nodes: Node[] = [];
  const groups: Group[] = [];
  const dropped: Plan["dropped"] = [];
  const alerts: Plan["alerts"] = [];

  for (const stop of request.stops) {
    const place = findPlace(stop.id)!;
    const windows = parseHours(place.hours)![day];
    if (!windows.length) {
      dropped.push({ id: place.id, name: place.name, reason: "Closed on this day." });
      continue;
    }
    nodes.push({ group: groups.length, windows, duration: Math.round(place.minutes * PACE[request.pace]) });
    groups.push({ kind: stop.must ? "must" : "optional" });
    points.push({ ...place, kind: "place" });
  }

  const taken = new Set<string>();
  const anchors = points.length ? points : [request.start];
  for (const meal of [...new Set(request.meals)]) {
    const { window, minutes } = MEALS[meal];
    if (window[1] < departAt || window[0] + minutes > deadline) continue;
    const found = mealCandidates(meal, anchors, request.veg, day, taken);
    if (!found.length) {
      alerts.push({ kind: "info", text: `No matching ${meal} spot was found near your stops.` });
      continue;
    }
    for (const f of found) {
      taken.add(f.id);
      const week = f.hours ? parseHours(f.hours) : null;
      nodes.push({ group: groups.length, windows: week ? week[day] : UNKNOWN_FOOD_HOURS, duration: minutes });
      points.push({
        id: f.id, name: f.name, lat: f.lat, lon: f.lon, area: f.cuisine?.replaceAll(";", ", ").replaceAll("_", " ") ?? f.kind,
        kind: "meal", meal, hours: f.hours, hoursVerified: false, outdoor: false,
      });
    }
    groups.push({ kind: "meal", startWindow: window });
  }

  const all: LatLon[] = [request.start, ...points];
  const matrix: Matrix = await getMatrix(all);
  const zones = all.map((a) => all.map((b) => zonesOnLeg(a, b)));

  const penalty = zones.map((row) => row.map((list) => Math.max(0, ...list.map((z) => z.extra))));
  const searched = new Map<string, (Journey | null)[]>();
  const journeysFrom = (from: number, at: number) => {
    const key = `${from}|${at}`;
    let found = searched.get(key);
    if (!found) searched.set(key, (found = journeys(all[from], all, at)));
    return found;
  };
  // With no bus or metro running, the leg is taken by auto-rickshaw.
  const byTransit = (from: number, to: number, at: number) => {
    const journey = journeysFrom(from, at)[to];
    if (journey) return journey.minutes;
    const slow = 1 + (estimatedRatio(from, to, at) - 1) * MODE.auto.traffic;
    return matrix.minutes[from][to] * MODE.auto.speed * slow;
  };
  // Congestion on the road itself, so it is the same for every vehicle.
  const estimatedRatio = (from: number, to: number, at: number) =>
    trafficFactor(at, weekend) * zoneMultiplier(penalty[from][to], at, weekend);
  const travel = (from: number, to: number, at: number) => {
    if (from === to) return 0;
    if (mode === "transit") return byTransit(from, to, Math.floor(at / TRANSIT_SLOT) * TRANSIT_SLOT);
    const slow = 1 + (estimatedRatio(from, to, at) - 1) * MODE[road].traffic;
    return matrix.minutes[from][to] * MODE[road].speed * slow + (to === 0 ? 0 : MODE[road].parking);
  };

  const problem: Problem = { departAt, deadline, nodes, groups, travel, returnToStart: request.returnToStart, keepOrder: request.keepOrder };
  const candidates = optimise(problem, 3);
  let best = candidates[0];
  let trafficSource: Plan["trafficSource"] = "estimated";
  let legMinutes = travel;
  // Live minutes by "from-to", without parking.
  const live = new Map<string, number>();

  // Live traffic only for the legs of the few best orders, to stay inside the free quota.
  const retime = (travelAt: Problem["travel"], orders = candidates) =>
    orders
      .map((c) => ({ order: c.order, ...simulate({ ...problem, travel: travelAt }, c.order) }))
      .filter((c) => c.end <= deadline && fits(problem, c))
      .sort((a, b) => a.end - b.end);

  if (mode === "transit" && best.order.length) {
    // The search used time slots. The day shown is timed from the exact minute of each departure.
    const exact = (from: number, to: number, at: number) => (from === to ? 0 : byTransit(from, to, Math.round(at)));
    let retimed = retime(exact);
    // If waits push every order past the end time, plan again with some slack.
    for (const slack of [20, 45, 90]) {
      if (retimed.length) break;
      retimed = retime(exact, optimise({ ...problem, deadline: deadline - slack }, 3));
    }
    if (retimed.length) [best, legMinutes] = [retimed[0], exact];
  } else if (liveTrafficEnabled() && best.order.length) {
    await Promise.all(
      candidates.flatMap((candidate) => {
        const hops = candidate.visits.map((v, i) => ({
          from: i ? candidate.order[i - 1] + 1 : 0,
          to: v.node + 1,
          at: v.depart,
        }));
        const last = candidate.visits.at(-1);
        if (last && request.returnToStart) hops.push({ from: last.node + 1, to: 0, at: last.leave });
        return hops.map(async (hop) => {
          const when = new Date(`${request.date}T${toClock(hop.at)}:00+05:30`);
          const minutes = await liveMinutes(all[hop.from], all[hop.to], when, road);
          if (minutes !== null) live.set(`${hop.from}-${hop.to}`, minutes);
        });
      }),
    );
    if (live.size) {
      trafficSource = "live";
      legMinutes = (from, to, at) => {
        const minutes = live.get(`${from}-${to}`);
        return minutes === undefined ? travel(from, to, at) : minutes + (to === 0 ? 0 : MODE[road].parking);
      };
      const retimed = retime(legMinutes);
      if (retimed.length) best = retimed[0];
      else {
        best = optimise({ ...problem, travel: legMinutes })[0];
      }
    }
  }

  const tracks: [number, number][][] = [];
  const walks: [number, number][][] = [];
  let metroUsed = false;
  const leg = (from: number, to: number, at: number): Visit["leg"] => {
    const minutes = Math.round(legMinutes(from, to, at));
    if (mode !== "transit") {
      const measured = live.get(`${from}-${to}`);
      const free = matrix.minutes[from][to] * MODE[road].speed;
      // Two stops at the same spot have no free-flow time to compare with.
      const ratio = measured === undefined ? estimatedRatio(from, to, at) : free ? measured / free : 1;
      return {
        km: +matrix.km[from][to].toFixed(1), minutes,
        zones: trafficFactor(at, weekend) >= 1.5 ? zones[from][to].map((z) => z.name) : [],
        traffic: trafficLevel(ratio),
      };
    }
    const journey = journeysFrom(from, Math.round(at))[to];
    if (!journey) {
      tracks.push([[all[from].lon, all[from].lat], [all[to].lon, all[to].lat]]);
      return { km: +matrix.km[from][to].toFixed(1), minutes, zones: [], ride: "Auto-rickshaw, no bus or metro at this time", traffic: trafficLevel(estimatedRatio(from, to, at)) };
    }
    metroUsed ||= journey.legs.some((l) => l.mode === "metro");
    tracks.push(journey.legs.flatMap((l) => l.path));
    walks.push(...journey.legs.filter((l) => l.mode === "walk").map((l) => l.path));
    const km = journey.legs.reduce((sum, l) => sum + l.meters, 0) / 1000;
    return { km: +km.toFixed(1), minutes, zones: [], ride: summary(journey) };
  };

  let previous = 0;
  const visits: Visit[] = best.visits.map((v) => {
    const point = points[v.node];
    const visit: Visit = {
      id: point.id, name: point.name, kind: point.kind, meal: point.meal, area: point.area,
      lat: point.lat, lon: point.lon, hours: point.hours, hoursVerified: point.hoursVerified, outdoor: point.outdoor,
      leg: leg(previous, v.node + 1, v.depart),
      arrive: toClock(v.arrive),
      begin: toClock(v.begin),
      leave: toClock(v.leave),
      waitMinutes: Math.round(v.begin - v.arrive),
    };
    previous = v.node + 1;
    return visit;
  });
  const lastLeave = best.visits.at(-1)?.leave ?? departAt;
  const returnLeg = request.returnToStart && visits.length ? leg(previous, 0, lastLeave) : null;

  const visited = new Set(visits.map((v) => v.id));
  for (const stop of request.stops) {
    if (visited.has(stop.id) || dropped.some((d) => d.id === stop.id)) continue;
    const place = findPlace(stop.id)!;
    dropped.push({ id: place.id, name: place.name, reason: "Does not fit between opening hours and your end time." });
  }
  for (const [i, group] of groups.entries()) {
    if (group.kind !== "meal") continue;
    const meal = points[nodes.findIndex((n) => n.group === i)].meal!;
    if (!visits.some((v) => v.meal === meal) && best.end > MEALS[meal].window[0]) {
      alerts.push({ kind: "info", text: `There was no room for a ${meal} break.` });
    }
  }

  const bottlenecks = [...new Set([...visits.map((v) => v.leg), returnLeg].flatMap((l) => l?.zones ?? []))];
  if (bottlenecks.length) {
    alerts.push({ kind: "traffic", text: `Rush-hour traffic is likely around ${bottlenecks.join(", ")}.` });
  }

  const rain = await rainByHour(request.date);
  if (rain) {
    const wet = visits.filter((v) => v.outdoor && (rain[Math.floor(toMinutes(v.begin) / 60)] ?? 0) >= 60);
    if (wet.length) {
      alerts.push({ kind: "weather", text: `Rain is likely during ${wet.map((v) => v.name).join(", ")}. Carry cover or swap for an indoor place.` });
    }
  }
  if (visits.some((v) => !v.hoursVerified)) {
    alerts.push({ kind: "hours", text: "Opening hours are not verified. Check before you go, especially on holidays." });
  }

  // Would leaving at a different time be meaningfully quicker?
  if (visits.length && trafficSource === "estimated" && mode !== "transit") {
    // Time on the road or waiting at a door, which is what a different start time can change.
    const lost = (start: number, result: ReturnType<typeof simulate>) =>
      result.end - start - result.visits.reduce((sum, v) => sum + v.leave - v.begin, 0);
    const stops = (result: { order: number[] }) =>
      result.order.map((i) => (points[i].kind === "meal" ? points[i].meal : points[i].id)).sort().join();
    const current = lost(departAt, best);
    let suggestion: { at: number; saves: number } | null = null;
    for (const shift of [-60, 60, 120]) {
      const at = departAt + shift;
      if (at < 300 || at >= deadline) continue;
      const other = optimise({ ...problem, departAt: at })[0];
      // Only compare days that include the same places and meals.
      if (stops(other) !== stops(best)) continue;
      const saves = Math.round(current - lost(at, other));
      if (saves >= 10 && saves > (suggestion?.saves ?? 0)) suggestion = { at, saves };
    }
    if (suggestion) {
      alerts.push({ kind: "departure", text: `Leaving at ${toClock(suggestion.at)} could save about ${suggestion.saves} minutes of travel and waiting.` });
    }
  }

  if (mode === "transit") {
    alerts.push({
      kind: "info",
      text: `Bus and metro times come from published timetables, not live positions.${metroUsed ? " Metro single tickets cost about ₹10 to ₹35." : ""}`,
    });
  }

  const path = [request.start, ...visits, ...(returnLeg ? [request.start] : [])];
  const legs = [...visits.map((v) => v.leg), ...(returnLeg ? [returnLeg] : [])];
  const legLines = mode === "transit" ? tracks : await getLegLines(path);
  return {
    request,
    visits,
    returnLeg,
    endTime: toClock(best.end),
    totalKm: +legs.reduce((sum, l) => sum + l.km, 0).toFixed(1),
    travelMinutes: legs.reduce((sum, l) => sum + l.minutes, 0),
    dropped,
    alerts,
    trafficSource,
    routingSource: matrix.source,
    geometry: legLines.flat(),
    legLines,
    walks,
  };
}

/** Whether a re-timed order still respects opening hours and meal windows. */
function fits(problem: Problem, result: ReturnType<typeof simulate>) {
  return result.visits.every((v) => {
    const node = problem.nodes[v.node];
    const window = problem.groups[node.group].startWindow;
    return (
      node.windows.some(([o, c]) => v.begin >= o && v.leave <= c) && (!window || v.begin <= window[1])
    );
  });
}
