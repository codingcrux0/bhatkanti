/**
 * Published benchmarks with published answers. The files are not in the repo: put burma14.tsp, ulysses16.tsp,
 * gr17.tsp and br17.atsp (TSPLIB95) and the unpacked SolomonPotvinBengio set with best.txt (lopez-ibanez.eu,
 * TSPTW makespan) in one folder, then run `OFFICIAL=<folder> npm run bench:official`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { optimise } from "@/lib/optimizer";

const DIR = process.env.OFFICIAL ?? "";

/** Shortest round trip from node 0 that reaches every other node inside its window. */
function solve(d: number[][], windows: [number, number][]) {
  const n = d.length - 1;
  const started = performance.now();
  const [best] = optimise({
    departAt: windows[0][0],
    deadline: windows[0][1],
    nodes: Array.from({ length: n }, (_, group) => ({ group, windows: [windows[group + 1]], duration: 0 })),
    groups: Array.from({ length: n }, () => ({ kind: "must" as const })),
    travel: (a, b) => d[a][b],
    returnToStart: true,
  });
  return { length: best.end - windows[0][0], visited: best.order.length, n, ms: performance.now() - started };
}

/** TSPLIB95 distances: full matrix, lower triangle, or geographical coordinates. */
function tsplib(file: string) {
  const text = readFileSync(join(DIR, file), "utf8");
  const n = Number(/DIMENSION\s*:\s*(\d+)/.exec(text)![1]);
  const section = text.split(/(?:EDGE_WEIGHT|NODE_COORD)_SECTION/)[1];
  const numbers = section.split(/EOF|DISPLAY_DATA_SECTION/)[0].trim().split(/\s+/).map(Number);
  const d = Array.from({ length: n }, () => Array<number>(n).fill(0));
  if (text.includes("FULL_MATRIX")) numbers.forEach((v, k) => (d[Math.floor(k / n)][k % n] = v));
  else if (text.includes("LOWER_DIAG_ROW")) {
    let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) d[i][j] = d[j][i] = numbers[k++];
  } else {
    const radians = (x: number) => (3.141592 * (Math.trunc(x) + (5 * (x - Math.trunc(x))) / 3)) / 180;
    const at = Array.from({ length: n }, (_, i) => [radians(numbers[i * 3 + 1]), radians(numbers[i * 3 + 2])]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [q1, q2, q3] = [Math.cos(at[i][1] - at[j][1]), Math.cos(at[i][0] - at[j][0]), Math.cos(at[i][0] + at[j][0])];
        d[i][j] = i === j ? 0 : Math.trunc(6378.388 * Math.acos(0.5 * ((1 + q1) * q2 - (1 - q1) * q3)) + 1);
      }
  }
  return d;
}

function tsptw(file: string) {
  const rows = readFileSync(join(DIR, "SolomonPotvinBengio", file), "utf8")
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => line.trim().split(/\s+/).map(Number));
  const n = rows[0][0];
  return { d: rows.slice(1, n + 1), windows: rows.slice(n + 1, 2 * n + 1) as [number, number][] };
}

describe.skipIf(!DIR)("published benchmarks", () => {
  const results: Record<string, object> = {};
  const check = (name: string, published: number, r: ReturnType<typeof solve>) => {
    results[name] = { places: r.n, published, ours: Number(r.length.toFixed(2)), seconds: (r.ms / 1000).toFixed(2) };
    expect(r.visited).toBe(r.n);
    expect(r.length).toBeCloseTo(published, 1);
  };

  it.each([
    ["burma14.tsp", 3323],
    ["ulysses16.tsp", 6859],
    ["gr17.tsp", 2085],
    ["br17.atsp", 39],
  ])("TSPLIB %s", { timeout: 120_000 }, (file, published) => {
    const d = tsplib(file);
    check(file, published, solve(d, d.map(() => [0, 1e9])));
  });

  it.each(["rc_202.2", "rc_203.4", "rc_205.1", "rc_206.1", "rc_207.4"])("time windows %s", { timeout: 120_000 }, (name) => {
    const best = readFileSync(join(DIR, "best.txt"), "utf8").split("\n").find((l) => l.startsWith(`${name}.txt`))!;
    const { d, windows } = tsptw(`${name}.txt`);
    check(name, Number(best.trim().split(/\s+/)[1]), solve(d, windows));
  });

  it("summary", () => console.table(results));
});
