/** A bus and metro journey as a line to follow, with what to do along it. */
import type { Route, Step } from "./nav";
import { toClock } from "./time";
import { journeys, type Ride } from "./transit";
import type { LatLon } from "./types";

const clock = (minutes: number) => toClock(Math.round(minutes) % 1440);
const metres = (m: number) => Math.max(10, Math.round(m / 10) * 10);

function step(leg: Ride): Step[] {
  if (leg.mode === "walk") {
    return [{ by: "walk", text: `Walk ${metres(leg.meters)} m to ${leg.to || "your destination"}`, along: 0 }];
  }
  const what = leg.mode === "metro" ? `the ${leg.line}` : `bus ${leg.line}`;
  const toward = leg.toward ? ` towards ${leg.toward}` : "";
  return [
    { by: leg.mode, text: `Take ${what}${toward} at ${clock(leg.depart)} from ${leg.from}`, along: 0 },
    { by: leg.mode, text: `Get off at ${leg.to} after ${leg.stops} ${leg.stops === 1 ? "stop" : "stops"}`, along: leg.meters },
  ];
}

export function transitRoute(from: LatLon, to: LatLon, now: number): Route | null {
  const [journey] = journeys(from, [to], now);
  if (!journey) return null;
  let along = 0;
  const steps: Step[] = [];
  for (const leg of journey.legs) {
    steps.push(...step(leg).map((s) => ({ ...s, along: along + s.along })));
    along += leg.meters;
  }
  steps.push({ text: "You have arrived", along });
  return {
    line: journey.legs.flatMap((l) => l.path),
    walks: journey.legs.filter((l) => l.mode === "walk").map((l) => l.path),
    steps, meters: along, minutes: journey.minutes, arrive: clock(now + journey.minutes),
  };
}
