import { describe, expect, it } from "vitest";
import { optimise, type Problem } from "@/lib/optimizer";
import { driveMinutes, ZONES } from "@/lib/traffic";

const allDay: [number, number][] = [[0, 1440]];

describe("how the order is decided", () => {
  it("never gets you there earlier by leaving later, which the optimiser relies on", () => {
    const extras = [0, ...new Set(ZONES.map((z) => z.extra))];
    let broken = 0;
    for (const weekend of [false, true]) {
      for (const mode of ["car", "bike", "auto"] as const) {
        for (const extra of extras) {
          for (let free = 5; free <= 90; free += 5) {
            let last = 0;
            for (let at = 0; at < 1440; at++) {
              const arrive = at + driveMinutes(free, extra, at, weekend, mode);
              if (arrive < last - 1e-9) broken++;
              last = arrive;
            }
          }
        }
      }
    }
    expect(broken).toBe(0);
  });

  it("goes to the far place first when rush hour is about to build up on its road", () => {
    // Weekday, leaving 07:00. Place 1 is near the start; place 2 is far out on a road that jams.
    // Only the way out to place 2 jams; coming back from it is quicker.
    const free = [[0, 10, 30], [10, 0, 35], [30, 25, 0]];
    const extra = (_: number, to: number) => (to === 2 ? 0.35 : 0);
    const problem: Problem = {
      departAt: 420,
      deadline: 900,
      nodes: [0, 1].map((group) => ({ group, windows: allDay, duration: 60 })),
      groups: [{ kind: "must" }, { kind: "must" }],
      travel: (a, b, at) => driveMinutes(free[a][b], extra(a, b), at, false, "car"),
    };
    expect(optimise(problem)[0].order).toEqual([1, 0]);
    // With the roads empty all day, the nearer place comes first.
    expect(optimise({ ...problem, travel: (a, b) => free[a][b] })[0].order).toEqual([0, 1]);
  });

  it("goes first to the place that closes first, even when it is farther", () => {
    const free = [[0, 5, 40], [5, 0, 40], [40, 40, 0]];
    const best = optimise({
      departAt: 600,
      deadline: 1200,
      nodes: [
        { group: 0, windows: allDay, duration: 60 },
        { group: 1, windows: [[540, 720]], duration: 60 },
      ],
      groups: [{ kind: "must" }, { kind: "must" }],
      travel: (a, b) => free[a][b],
    })[0];
    expect(best.order).toEqual([1, 0]);
  });
});
