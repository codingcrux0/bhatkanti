/**
 * Exact stop ordering with opening hours and time-of-day travel times.
 *
 * Dynamic programming over (groups visited, last node), keeping the earliest
 * finish for each state. This is exact as long as leaving later never gets you
 * there earlier, which the traffic model guarantees.
 */
import { earliestStart, type Interval } from "./hours";

/** One place you could go. Nodes in the same group are alternatives (e.g. lunch spots). */
export type Node = { group: number; windows: Interval[]; duration: number };

export type Group = { kind: "must" | "optional" | "meal"; startWindow?: Interval };

export type Problem = {
  departAt: number;
  deadline: number;
  nodes: Node[];
  groups: Group[];
  /** Index 0 is the starting point, index i + 1 is nodes[i]. */
  travel: (from: number, to: number, departAt: number) => number;
  returnToStart?: boolean;
  /** Places are visited in the order of their groups. Meals fit in anywhere. */
  keepOrder?: boolean;
};

export type Solution = {
  order: number[];
  visits: { node: number; depart: number; arrive: number; begin: number; leave: number }[];
  end: number;
};

export function optimise(p: Problem, keep = 1): Solution[] {
  const g = p.groups.length;
  const n = p.nodes.length;
  if (g > 16) throw new Error("Too many stops to plan at once");
  const size = (1 << g) * n;
  const finish = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);

  const places = p.groups.reduce((bits, group, i) => (group.kind === "meal" ? bits : bits | (1 << i)), 0);

  const relax = (mask: number, from: number, time: number, prev: number) => {
    for (let i = 0; i < n; i++) {
      const node = p.nodes[i];
      const bit = 1 << node.group;
      if (mask & bit) continue;
      // A place higher up the list cannot follow one lower down.
      if (p.keepOrder && places & bit && (mask & places) > bit) continue;
      const arrive = time + p.travel(from, i + 1, time);
      const window = p.groups[node.group].startWindow;
      const earliest = window ? Math.max(arrive, window[0]) : arrive;
      const begin = earliestStart(node.windows, earliest, node.duration);
      if (begin === null || (window && begin > window[1])) continue;
      const leave = begin + node.duration;
      if (leave > p.deadline) continue;
      const state = (mask | bit) * n + i;
      if (leave < finish[state]) {
        finish[state] = leave;
        parent[state] = prev;
      }
    }
  };

  relax(0, 0, p.departAt, -1);
  for (let mask = 1; mask < 1 << g; mask++) {
    for (let last = 0; last < n; last++) {
      const state = mask * n + last;
      if (finish[state] !== Infinity) relax(mask, last + 1, finish[state], state);
    }
  }

  // Rank: most must-stops, then meals honoured, then optional stops, then earliest finish.
  const score = (mask: number, end: number) => {
    let must = 0;
    let meals = 0;
    let optional = 0;
    // Between equally full days, the one with places higher up the list wins.
    let rank = 0;
    p.groups.forEach((group, i) => {
      const visited = (mask & (1 << i)) !== 0;
      if (group.kind !== "meal" && visited) rank += g - i;
      if (group.kind === "must" && visited) must++;
      if (group.kind === "optional" && visited) optional++;
      if (group.kind === "meal" && (visited || end <= group.startWindow![0])) meals++;
    });
    return must * 1e6 + meals * 1e4 + optional * 1e3 + rank;
  };

  const finals: { state: number; score: number; end: number }[] = [
    { state: -1, score: score(0, p.departAt), end: p.departAt },
  ];
  for (let state = n; state < size; state++) {
    if (finish[state] === Infinity) continue;
    const end = p.returnToStart
      ? finish[state] + p.travel((state % n) + 1, 0, finish[state])
      : finish[state];
    if (end > p.deadline) continue;
    finals.push({ state, score: score(Math.floor(state / n), end), end });
  }
  finals.sort((a, b) => b.score - a.score || a.end - b.end);

  return finals
    .filter((f) => f.score === finals[0].score)
    .slice(0, keep)
    .map((f) => {
      const order: number[] = [];
      for (let s = f.state; s >= 0; s = parent[s]) order.unshift(s % n);
      return { order, ...simulate(p, order) };
    });
}

/** Replays a fixed order, so the same plan can be re-timed with different travel times. */
export function simulate(p: Problem, order: number[]) {
  let time = p.departAt;
  let from = 0;
  const visits = order.map((i) => {
    const node = p.nodes[i];
    const depart = time;
    const arrive = depart + p.travel(from, i + 1, depart);
    const window = p.groups[node.group].startWindow;
    const earliest = window ? Math.max(arrive, window[0]) : arrive;
    const begin = earliestStart(node.windows, earliest, node.duration) ?? earliest;
    time = begin + node.duration;
    from = i + 1;
    return { node: i, depart, arrive, begin, leave: time };
  });
  const end = p.returnToStart && order.length ? time + p.travel(from, 0, time) : time;
  return { visits, end };
}
