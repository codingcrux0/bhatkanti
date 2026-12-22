// Builds data/search.json: every named place in Pune and PCMC from the road extract (OpenStreetMap, ODbL).
// Run scripts/setup-routing.sh first. Needs Docker.
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const out = await mkdtemp(join(tmpdir(), "bk-index-"));
// Cash points, fuel and toilets are useful even when nobody has named them.
const filter = "nwr/name nwr/name:en nwr/amenity=atm,fuel,toilets,charging_station";
execFileSync("docker", [
  "run", "--rm", "-v", `${resolve("routing")}:/in:ro`, "-v", `${out}:/out`, "debian:bookworm-slim", "sh", "-c",
  "apt-get update -qq && apt-get install -qq -y osmium-tool >/dev/null && " +
    `osmium tags-filter /in/pune.osm.pbf ${filter} -o /tmp/n.pbf && ` +
    "osmium export /tmp/n.pbf -f geojsonseq -x print_record_separator=false --add-unique-id=type_id -o /out/named.geojsonl",
], { stdio: "inherit" });

const KEYS = ["amenity", "shop", "tourism", "leisure", "historic", "healthcare", "office", "craft", "railway",
  "aeroway", "public_transport", "highway", "place", "natural", "waterway", "man_made", "club", "emergency", "landuse", "building"];
const LABELS = {
  fuel: "petrol pump", place_of_worship: "place of worship", fast_food: "fast food", bus_stop: "bus stop",
  charging_station: "charging station", suburb: "locality", neighbourhood: "locality", quarter: "locality",
  residential: "residential area", yes: "building", station: "station", platform: "bus stop",
};
const ROADS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential",
  "living_street", "service", "pedestrian", "footway", "path", "track", "road", "trunk_link", "primary_link", "secondary_link"]);

function kindOf(t) {
  for (const key of KEYS) {
    const v = t[key];
    if (!v) continue;
    if (key === "highway" && ROADS.has(v)) return "road";
    if (key === "office") return "office";
    if (key === "shop") return v === "yes" ? "shop" : `${v.replaceAll("_", " ")} shop`;
    if (key === "building") return v === "yes" || v === "residential" || v === "apartments" ? "building" : v.replaceAll("_", " ");
    return (LABELS[v] ?? v).replaceAll("_", " ").split(";")[0];
  }
  return "place";
}

function centre({ type, coordinates }) {
  if (type === "Point") return coordinates;
  if (type === "LineString") return coordinates[Math.floor(coordinates.length / 2)];
  const ring = coordinates[0][0];
  return ring.reduce(([x, y], [a, b]) => [x + a / ring.length, y + b / ring.length], [0, 0]);
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const rows = [];
const localities = [];
for await (const line of createInterface({ input: createReadStream(join(out, "named.geojsonl")) })) {
  const { id, geometry, properties: t } = JSON.parse(line);
  // The export also carries the unnamed points that roads are drawn from.
  const unnamedService = ["atm", "fuel", "toilets", "charging_station"].includes(t.amenity);
  if (t.boundary || t.route || !(t["name:en"] ?? t.name ?? unnamedService)) continue;
  const kind = kindOf(t);
  const name = (t["name:en"] ?? t.name ?? t.brand ?? t.operator ?? cap(kind)).trim().slice(0, 80);
  const at = centre(geometry);
  const alt = [...new Set([t.name, t.alt_name, t["name:mr"], t["name:hi"], t.old_name, t.brand])]
    .filter((v) => v && v !== name).join(" ");
  if (["suburb", "neighbourhood", "village", "town", "quarter"].includes(t.place)) localities.push({ name, at });
  rows.push({ id, name, kind, at, hours: t.opening_hours ?? "", alt, street: t["addr:street"] ?? "" });
}

// A road arrives as many short pieces; keep one per name within about a kilometre.
const seen = new Map();
const index = [];
for (const r of rows) {
  const key = `${r.name.toLowerCase()}|${r.kind}`;
  const kept = seen.get(key) ?? [];
  if (kept.some((at) => near(at, r.at) < (r.kind === "road" ? 0.02 : 0.0015))) continue;
  seen.set(key, [...kept, r.at]);
  let area = "";
  let best = 0.03;
  for (const l of localities) {
    const d = near(l.at, r.at);
    if (d < best && l.name !== r.name) [best, area] = [d, l.name];
  }
  index.push([r.id, r.name, r.kind, [r.street, area].filter(Boolean).join(", "), +r.at[1].toFixed(5), +r.at[0].toFixed(5), r.hours, r.alt]);
}

await writeFile("data/search.json", "[\n" + index.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n");
await rm(out, { recursive: true });
console.log(`${index.length} places written to data/search.json`);
const ids = new Set(index.map((r) => r[0]));
for (const [id, name] of JSON.parse(await readFile("data/pinned.json", "utf8"))) if (!ids.has(id)) console.warn(`Pinned place is gone: ${name} (${id})`);
