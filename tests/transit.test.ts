import { describe, expect, it } from "vitest";
import { transitRoute } from "@/lib/transit-route";
import { createTransit, journeys, summary, type Network } from "@/lib/transit";

// Stops about 2 km apart along one parallel, and a second line branching north.
const network: Network = {
  stops: [["A", 18.5, 73.8], ["B", 18.5, 73.82], ["C", 18.5, 73.84], ["D", 18.52, 73.84]],
  patterns: [
    { m: "bus", n: "1", h: "C", s: [0, 1, 2], t: [0, 8, 16], d: [600, 630], p: [[73.8, 18.5], [73.84, 18.5]] },
    { m: "metro", n: "Aqua Line", h: "D", s: [2, 3], t: [0, 5], d: [610, 620, 640], p: [[73.84, 18.5], [73.84, 18.52]] },
  ],
};
const find = createTransit(network);
const at = (i: number) => ({ lat: network.stops[i][1], lon: network.stops[i][2] });

describe("public transport search", () => {
  it("waits for the bus and changes onto the metro", () => {
    const [journey] = find(at(0), [at(3)], 590);
    expect(journey!.legs.map((l) => [l.mode, l.depart, l.arrive])).toEqual([["bus", 600, 616], ["metro", 620, 625]]);
    expect(journey!.minutes).toBe(35);
    expect(summary(journey!)).toBe("Bus 1 → Aqua Line");
  });

  it("takes the next bus when the first has gone", () => {
    const [journey] = find(at(0), [at(2)], 601);
    expect(journey!.legs[0].depart).toBe(630);
  });

  it("walks a short hop and reports nothing when services have ended", () => {
    const [short, late] = find(at(0), [{ lat: 18.501, lon: 73.801 }, at(2)], 700);
    expect(short!.legs.map((l) => l.mode)).toEqual(["walk"]);
    expect(late).toBeNull();
  });
});

describe("Pune timetables", () => {
  const vanaz = { lat: 18.5071, lon: 73.8052 };
  const ramwadi = { lat: 18.5574, lon: 73.9089 };

  it("crosses the city by day and follows a sensible line", () => {
    const [journey] = journeys(vanaz, [ramwadi], 10 * 60);
    expect(journey!.minutes).toBeGreaterThan(20);
    expect(journey!.minutes).toBeLessThan(75);
    expect(journey!.legs.some((l) => l.mode === "metro")).toBe(true);
  });

  it("gives steps that end with the arrival", () => {
    const route = transitRoute(vanaz, ramwadi, 10 * 60)!;
    expect(route.steps.at(-1)!.text).toBe("You have arrived");
    expect(route.steps.map((s) => s.along)).toEqual([...route.steps.map((s) => s.along)].sort((a, b) => a - b));
    expect(route.arrive).toMatch(/^1[01]:\d\d$/);
  });
});
