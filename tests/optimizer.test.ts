import { describe, expect, it } from "vitest";
import { optimise, type Problem } from "@/lib/optimizer";

const flat = (matrix: number[][]) => (a: number, b: number) => matrix[a][b];

describe("optimise", () => {
  it("looks ahead instead of taking the nearest stop first", () => {
    // Stop 1 is nearest but stays open all day; stop 2 closes early.
    const problem: Problem = {
      departAt: 600,
      deadline: 1200,
      nodes: [
        { group: 0, windows: [[0, 1440]], duration: 60 },
        { group: 1, windows: [[0, 700]], duration: 60 },
      ],
      groups: [{ kind: "must" }, { kind: "must" }],
      travel: flat([[0, 5, 30], [5, 0, 30], [30, 30, 0]]),
    };
    expect(optimise(problem)[0].order).toEqual([1, 0]);
  });

  it("drops the optional stop, not the must stop, when time runs out", () => {
    const best = optimise({
      departAt: 600,
      deadline: 700,
      nodes: [
        { group: 0, windows: [[0, 1440]], duration: 60 },
        { group: 1, windows: [[0, 1440]], duration: 60 },
      ],
      groups: [{ kind: "optional" }, { kind: "must" }],
      travel: () => 10,
    })[0];
    expect(best.order).toEqual([1]);
  });

  it("places a meal inside its window", () => {
    const best = optimise({
      departAt: 600,
      deadline: 1200,
      nodes: [
        { group: 0, windows: [[0, 1440]], duration: 60 },
        { group: 1, windows: [[0, 1440]], duration: 60 },
        { group: 2, windows: [[0, 1440]], duration: 45 },
      ],
      groups: [{ kind: "must" }, { kind: "must" }, { kind: "meal", startWindow: [720, 870] }],
      travel: () => 10,
    })[0];
    const meal = best.visits.find((v) => v.node === 2)!;
    expect(meal.begin).toBeGreaterThanOrEqual(720);
    expect(meal.begin).toBeLessThanOrEqual(870);
  });

  it("skips a meal when the day ends before meal time", () => {
    const best = optimise({
      departAt: 540,
      deadline: 1200,
      nodes: [
        { group: 0, windows: [[0, 1440]], duration: 30 },
        { group: 1, windows: [[0, 1440]], duration: 45 },
      ],
      groups: [{ kind: "must" }, { kind: "meal", startWindow: [1140, 1290] }],
      travel: () => 10,
    })[0];
    expect(best.order).toEqual([0]);
  });

  it("counts the return trip against the deadline", () => {
    const plans = optimise({
      departAt: 600,
      deadline: 700,
      nodes: [{ group: 0, windows: [[0, 1440]], duration: 60 }],
      groups: [{ kind: "must" }],
      travel: () => 30,
      returnToStart: true,
    });
    expect(plans[0].order).toEqual([]);
  });

  it("follows the list when asked to, and drops the lowest place first", () => {
    const stop = (group: number) => ({ group, windows: [[0, 1440]] as [number, number][], duration: 60 });
    const problem = {
      departAt: 600,
      deadline: 1000,
      nodes: [stop(0), stop(1)],
      groups: [{ kind: "must" as const }, { kind: "must" as const }],
      // The second place is much quicker to reach first.
      travel: (from: number, to: number) => (from === 0 && to === 1 ? 90 : 10),
    };
    expect(optimise(problem)[0].order).toEqual([1, 0]);
    expect(optimise({ ...problem, keepOrder: true })[0].order).toEqual([0, 1]);
    expect(optimise({ ...problem, deadline: 700, travel: () => 10 })[0].order).toEqual([0]);
  });

  it("matches brute force on random time-dependent days", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let run = 0; run < 200; run++) {
      const n = 2 + rand(5);
      const base = Array.from({ length: n + 1 }, () => Array.from({ length: n + 1 }, () => 5 + rand(60)));
      // Smoothly rising and falling traffic, so leaving later never arrives earlier.
      const travel = (a: number, b: number, t: number) => base[a][b] * (1 + 0.3 * Math.sin(t / 200) ** 2);
      const nodes = Array.from({ length: n }, (_, i) => {
        const open = 540 + rand(300);
        return { group: i, windows: [[open, open + 150 + rand(400)]] as [number, number][], duration: 20 + rand(70) };
      });
      const deadline = 800 + rand(500);
      const got = optimise({ departAt: 540, deadline, nodes, groups: nodes.map(() => ({ kind: "must" as const })), travel })[0];

      let bestCount = 0;
      let bestRank = 0;
      let bestEnd = 540;
      const walk = (used: Set<number>, at: number, t: number) => {
        // Most places, then the ones higher up the list, then the earliest finish.
        const rank = [...used].reduce((sum, i) => sum + n - i, 0);
        const better = used.size - bestCount || rank - bestRank || bestEnd - t;
        if (better > 0) [bestCount, bestRank, bestEnd] = [used.size, rank, t];
        nodes.forEach((node, i) => {
          if (used.has(i)) return;
          const arrive = t + travel(at, i + 1, t);
          const [o, c] = node.windows[0];
          const finish = Math.max(arrive, o) + node.duration;
          if (finish > c || finish > deadline) return;
          walk(new Set([...used, i]), i + 1, finish);
        });
      };
      walk(new Set(), 0, 540);
      expect(got.order.length).toBe(bestCount);
      expect(got.end).toBeCloseTo(bestEnd, 6);
    }
  });
});
