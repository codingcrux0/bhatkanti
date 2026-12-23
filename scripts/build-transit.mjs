// Builds data/transit.json: PMPML buses from a community GTFS feed (MIT-0) and the Pune Metro
// Purple and Aqua lines from OpenStreetMap (ODbL). Run scripts/setup-routing.sh first. Needs Docker and unzip.
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const FEED = "https://raw.githubusercontent.com/croyla/pmpml-gtfs/main/pmpml_gtfs_compat.zip";
const tmp = await mkdtemp(join(tmpdir(), "bk-transit-"));
const res = await fetch(FEED);
if (!res.ok) throw new Error(`Bus feed: HTTP ${res.status}`);
await writeFile(join(tmp, "gtfs.zip"), Buffer.from(await res.arrayBuffer()));
execFileSync("unzip", ["-q", join(tmp, "gtfs.zip"), "stops.txt", "routes.txt", "trips.txt", "stop_times.txt", "shapes.txt", "-d", join(tmp, "gtfs")]);

const cells = (line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1)
  .map(([, v]) => (v.startsWith('"') ? v.slice(1, -1).replaceAll('""', '"') : v));
async function each(file, fn) {
  let head;
  for await (const line of createInterface({ input: createReadStream(join(tmp, "gtfs", file)), crlfDelay: Infinity })) {
    if (!line) continue;
    const row = cells(line.replace(/^﻿/, ""));
    if (!head) head = row;
    else fn(Object.fromEntries(head.map((h, i) => [h, row[i]])));
  }
}
const round = (n) => Math.round(n * 1e5) / 1e5;
const minutes = (t) => Number(t.slice(0, -6)) * 60 + Number(t.slice(-5, -3));

/** Douglas-Peucker: drops shape points that move the line by less than about 12 m. */
function simplify(line, limit = 0.00011) {
  if (line.length < 3) return line;
  const [ax, ay] = line[0];
  const [bx, by] = line.at(-1);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    if (d > worst) [worst, at] = [d, i];
  }
  if (worst <= limit) return [line[0], line.at(-1)];
  return [...simplify(line.slice(0, at + 1), limit).slice(0, -1), ...simplify(line.slice(at), limit)];
}

const stops = [];
const stopIndex = new Map();
await each("stops.txt", (s) => {
  stopIndex.set(s.stop_id, stops.length);
  stops.push([s.stop_name.trim(), round(+s.stop_lat), round(+s.stop_lon)]);
});
const routeName = new Map();
await each("routes.txt", (r) => routeName.set(r.route_id, r.route_short_name || r.route_id));
const trips = new Map();
await each("trips.txt", (t) => trips.set(t.trip_id, { route: routeName.get(t.route_id), head: t.trip_headsign, shape: t.shape_id, times: [] }));
await each("stop_times.txt", (s) => trips.get(s.trip_id)?.times.push([+s.stop_sequence, stopIndex.get(s.stop_id), minutes(s.departure_time)]));
const shapes = new Map();
await each("shapes.txt", (s) => {
  if (!shapes.has(s.shape_id)) shapes.set(s.shape_id, []);
  shapes.get(s.shape_id).push([+s.shape_pt_sequence, round(+s.shape_pt_lon), round(+s.shape_pt_lat)]);
});

// Trips that call at the same stops share one pattern and differ only in when they leave.
const patterns = new Map();
for (const t of trips.values()) {
  if (t.times.length < 2) continue;
  t.times.sort((a, b) => a[0] - b[0]);
  const s = t.times.map((x) => x[1]);
  const key = `${t.route}|${s.join()}`;
  const start = t.times[0][2];
  const p = patterns.get(key);
  if (p) p.d.push(start);
  else {
    const shape = (shapes.get(t.shape) ?? []).sort((a, b) => a[0] - b[0]).map(([, x, y]) => [x, y]);
    patterns.set(key, { m: "bus", n: t.route, h: t.head, s, t: t.times.map((x) => x[2] - start), d: [start],
      p: simplify(shape.length > 1 ? shape : s.map((i) => [stops[i][2], stops[i][1]])) });
  }
}
const all = [...patterns.values()];
for (const p of all) p.d.sort((a, b) => a - b);

// Metro: stop order, running time and frequency come from the OpenStreetMap route relations.
execFileSync("docker", [
  "run", "--rm", "-v", `${resolve("routing")}:/in:ro`, "-v", `${tmp}:/out`, "debian:bookworm-slim", "sh", "-c",
  "apt-get update -qq && apt-get install -qq -y osmium-tool >/dev/null && " +
    "osmium tags-filter /in/pune.osm.pbf r/route=subway -o /tmp/m.pbf && osmium cat /tmp/m.pbf -f opl -o /out/metro.opl",
], { stdio: "inherit" });

const decode = (s) => s.replace(/%([0-9a-f]+)%/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
const tags = (field = "") => Object.fromEntries(field.split(",").filter(Boolean).map((kv) => kv.split("=").map(decode)));
const nodes = new Map();
const ways = new Map();
const relations = [];
for await (const line of createInterface({ input: createReadStream(join(tmp, "metro.opl")) })) {
  const f = Object.fromEntries(line.split(" ").map((part) => [part[0], part.slice(1)]));
  if (f.n !== undefined && line[0] === "n") nodes.set(f.n, { at: [round(+f.x), round(+f.y)], tags: tags(f.T) });
  else if (line[0] === "w") ways.set(f.w, f.N.split(",").map((n) => n.slice(1)));
  else if (line[0] === "r") relations.push({ tags: tags(f.T), members: f.M.split(",").map((m) => m.split("@")) });
}

const gap = (a, b) => Math.hypot((a[0] - b[0]) * 105.6, (a[1] - b[1]) * 111.2);
const HEADWAY = (m) => ((m >= 480 && m < 660) || (m >= 960 && m < 1200) ? 7 : 10);
const departures = [];
for (let m = 360; m <= 1380; m += HEADWAY(m)) departures.push(m);
const stopAt = new Map();

for (const { tags: t, members } of relations) {
  // Line 3 is only partly open and has no settled timetable, so it is left out.
  const colour = t.colour;
  if (colour !== "aqua" && colour !== "purple") continue;
  const name = colour === "aqua" ? "Aqua Line" : "Purple Line";
  let track = [];
  for (const [ref, role] of members) {
    if (ref[0] !== "w" || role) continue;
    let pts = (ways.get(ref.slice(1)) ?? []).map((n) => nodes.get(n).at);
    if (!pts.length) continue;
    if (track.length) {
      const end = track.at(-1);
      // The first way may have been taken backwards.
      if (track.length && gap(track[0], pts[0]) < Math.min(gap(end, pts[0]), gap(end, pts.at(-1)))) track.reverse();
      if (gap(track.at(-1), pts.at(-1)) < gap(track.at(-1), pts[0])) pts = pts.reverse();
    }
    track = track.concat(pts);
  }
  const called = members.filter(([ref, role]) => ref[0] === "n" && role.startsWith("stop")).map(([ref]) => nodes.get(ref.slice(1)));
  if (called.length < 2 || track.length < 2) throw new Error(`${name}: stops or track missing`);
  const s = called.map((n) => {
    const label = (n.tags["name:en"] ?? n.tags.name ?? "Metro station").replace(/ metro station$/i, "").replace(/\s*\((Aqua|Purple) Line\)/i, "");
    const key = `${label}|${name}`;
    if (!stopAt.has(key)) {
      stopAt.set(key, stops.length);
      stops.push([`${label} metro`, n.at[1], n.at[0]]);
    }
    return stopAt.get(key);
  });
  const along = [0];
  for (let i = 1; i < called.length; i++) along.push(along[i - 1] + gap(called[i - 1].at, called[i].at));
  const [h, m] = (t.duration ?? "00:30").split(":").map(Number);
  all.push({ m: "metro", n: name, h: stops[s.at(-1)][0].replace(/ metro$/, ""), s,
    t: along.map((d) => Math.round((d / along.at(-1)) * (h * 60 + m))), d: departures, p: simplify(track) });
}

await writeFile("data/transit.json", JSON.stringify({ stops, patterns: all }) + "\n");

// The browser only needs the metro, to draw it on the map.
const rail = all.filter((p) => p.m === "metro");
const lines = [...new Map(rail.map((p) => [p.n, { name: p.n, line: p.p }])).values()];
const stations = [...new Set(rail.flatMap((p) => p.s))].map((i) => ({ name: stops[i][0].replace(/ metro$/, ""), at: [stops[i][2], stops[i][1]] }));
await writeFile("data/metro.json", JSON.stringify({ lines, stations }) + "\n");
await rm(tmp, { recursive: true });
console.log(`${stops.length} stops, ${all.length} patterns (${all.filter((p) => p.m === "metro").length} metro)`);
