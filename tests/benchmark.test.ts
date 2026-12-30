/** Compares ways of ordering a day on real Pune roads. Needs the local router: `npm run bench`. */
import { describe, expect, it } from "vitest";
import { parseHours, earliestStart } from "@/lib/hours";
import { optimise, type Problem } from "@/lib/optimizer";
import { AREAS, PLACES } from "@/lib/places";
import { getMatrix } from "@/lib/routing";
import { driveMinutes, zonesOnLeg } from "@/lib/traffic";
import { MODE } from "@/lib/modes";

const DAYS = 500;
const STOPS = 6;

let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

function permutations(items: number[]): number[][] {
  if (items.length < 2) return [items];
  return items.flatMap((first) => permutations(items.filter((i) => i !== first)).map((rest) => [first, ...rest]));
}

/** Walks an order with real travel times, passing over any place that is shut or no longer fits. */
function walk(p: Problem, order: number[]) {
  let time = p.departAt;
  let from = 0;
  let count = 0;
  for (const i of order) {
    const node = p.nodes[i];
    const begin = earliestStart(node.windows, time + p.travel(from, i + 1, time), node.duration);
    if (begin === null || begin + node.duration > p.deadline) continue;
    time = begin + node.duration;
    from = i + 1;
    count++;
  }
  return { count, end: time };
}

/** Always drive to the closest place not yet visited. */
function nearestNext(km: number[][]) {
  const left = new Set(km.slice(1).map((_, i) => i));
  const order: number[] = [];
  let from = 0;
  while (left.size) {
    const next = [...left].reduce((a, b) => (km[from][b + 1] < km[from][a + 1] ? b : a));
    order.push(next);
    left.delete(next);
    from = next + 1;
  }
  return order;
}

const total = (km: number[][], order: number[]) => order.reduce((sum, i, n) => sum + km[n ? order[n - 1] + 1 : 0][i + 1], 0);
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

describe.skipIf(!process.env.BENCH)("benchmark", () => {
  it("ordering quality and speed", { timeout: 600_000 }, async () => {
    const orders = permutations([...Array(STOPS).keys()]);
    const names = ["Nearest next", "Shortest distance", "Best order, traffic ignored", "Bhatkanti"];
    const days: { count: number; end: number }[][] = [];
    const truth: { count: number; end: number }[] = [];
    let changedByTraffic = 0;

    for (let d = 0; d < DAYS; d++) {
      const weekday = d % 7;
      const weekend = weekday >= 5;
      const stops = new Set<(typeof PLACES)[number]>();
      while (stops.size < STOPS) stops.add(pick(PLACES));
      const places = [...stops];
      const points = [pick(AREAS), ...places];
      const matrix = await getMatrix(points);
      expect(matrix.source).toBe("roads");
      const extra = points.map((a) => points.map((b) => Math.max(0, ...zonesOnLeg(a, b).map((z) => z.extra))));
      const problem: Problem = {
        departAt: pick([480, 540, 600, 720, 960]),
        deadline: 1380,
        nodes: places.map((p, i) => ({ group: i, windows: parseHours(p.hours)![weekday], duration: p.minutes })),
        groups: places.map(() => ({ kind: "must" as const })),
        travel: (a, b, at) => driveMinutes(matrix.minutes[a][b], extra[a][b], at, weekend, "car") + MODE.car.parking,
      };
      const shortest = orders.reduce((a, b) => (total(matrix.km, b) < total(matrix.km, a) ? b : a));
      const blind = optimise({ ...problem, travel: (a, b) => matrix.minutes[a][b] + MODE.car.parking })[0].order;
      const ours = optimise(problem)[0].order;
      // Places the traffic-blind plan left out go last, so they still get a chance.
      const complete = (order: number[]) => [...order, ...places.map((_, i) => i).filter((i) => !order.includes(i))];
      if (blind.join() !== ours.join()) changedByTraffic++;
      days.push([nearestNext(matrix.km), shortest, complete(blind), ours].map((order) => walk(problem, order)));
      truth.push(orders.map((o) => walk(problem, o)).reduce((a, b) => (b.count > a.count || (b.count === a.count && b.end < a.end) ? b : a)));
    }

    const full = days.map((_, d) => d).filter((d) => days[d].every((r) => r.count === STOPS));
    const ours = names.length - 1;
    console.log(`\n${DAYS} random days, ${STOPS} places each, car, estimated traffic. All methods fit every place on ${full.length} days.`);
    console.table(
      Object.fromEntries(
        names.map((name, s) => [name, {
          "places visited": average(days.map((r) => r[s].count)).toFixed(2),
          "days with every place %": ((100 * days.filter((r) => r[s].count === STOPS).length) / DAYS).toFixed(1),
          "minutes later than Bhatkanti": average(full.map((d) => days[d][s].end - days[d][ours].end)).toFixed(1),
          "days Bhatkanti is better %": s === ours ? "-" : ((100 * days.filter((r) => r[ours].count > r[s].count || (r[ours].count === r[s].count && r[ours].end < r[s].end - 0.5)).length) / DAYS).toFixed(1),
        }]),
      ),
    );
    const optimal = days.filter((r, d) => r[ours].count === truth[d].count && (truth[d].count < STOPS || r[ours].end - truth[d].end < 1e-6)).length;
    console.log(`Matches the best of all ${orders.length} orders on ${optimal} of ${DAYS} days.`);
    console.log(`Traffic changed the chosen order on ${changedByTraffic} of ${DAYS} days.`);

    for (const size of [4, 6, 8, 10]) {
      const times: number[] = [];
      for (let run = 0; run < 50; run++) {
        const free = Array.from({ length: size + 1 }, () => Array.from({ length: size + 1 }, () => 5 + random() * 40));
        const problem: Problem = {
          departAt: 480,
          deadline: 1440,
          nodes: Array.from({ length: size }, (_, group) => ({ group, windows: [[540, 1320]], duration: 45 })),
          groups: Array.from({ length: size }, () => ({ kind: "must" })),
          travel: (a, b, at) => driveMinutes(free[a][b], 0.2, at, false, "car"),
        };
        const started = performance.now();
        optimise(problem);
        times.push(performance.now() - started);
      }
      times.sort((a, b) => a - b);
      console.log(`${size} places: median ${times[25].toFixed(2)} ms, slowest ${times.at(-1)!.toFixed(2)} ms`);
    }
  });
});
