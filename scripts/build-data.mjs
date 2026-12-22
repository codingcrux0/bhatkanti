// Builds data/places.json from the curated list plus OpenStreetMap (ODbL).
// Coordinates come from Nominatim (1 request per second, per its usage policy).
import { readFile, writeFile } from "node:fs/promises";

const BBOX = { minLon: 73.55, minLat: 18.3, maxLon: 74.05, maxLat: 18.85 };
const UA = "bhatkanti-college-project/0.1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function geocode(query) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "1",
    viewbox: `${BBOX.minLon},${BBOX.maxLat},${BBOX.maxLon},${BBOX.minLat}`,
    bounded: "1",
  });
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const [hit] = await res.json();
  return hit ? { lat: +(+hit.lat).toFixed(6), lon: +(+hit.lon).toFixed(6), osm: `${hit.osm_type}/${hit.osm_id}`, found: hit.display_name } : null;
}

async function overpass() {
  const b = `(${BBOX.minLat},${BBOX.minLon},${BBOX.maxLat},${BBOX.maxLon})`;
  const q = `[out:json][timeout:150];(
    nwr["amenity"~"^(restaurant|cafe)$"]["name"]${b};
    nwr["tourism"="hotel"]["name"]${b};
  );out center tags;`;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "User-Agent": UA },
    body: new URLSearchParams({ data: q }),
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  return (await res.json()).elements;
}

const lines = (await readFile("data/curated.txt", "utf8")).split("\n").filter((l) => l && !l.startsWith("#"));
const places = [];
const missing = [];
for (const line of lines) {
  const [id, name, query, category, outdoor, minutes, popularity, hours, area, note, fixedPoint] = line.split("|");
  let hit;
  if (fixedPoint) {
    const [lat, lon] = fixedPoint.split(",").map(Number);
    hit = { lat, lon, found: "fixed point from OpenStreetMap" };
  } else {
    hit = await geocode(query);
    await sleep(1100);
  }
  if (!hit) {
    missing.push(id);
    continue;
  }
  console.log(`${id} -> ${hit.found}`);
  places.push({
    id, name, category, area, note,
    lat: hit.lat, lon: hit.lon,
    outdoor: outdoor === "y",
    minutes: Number(minutes),
    popularity: Number(popularity),
    hours,
    hoursVerified: false,
  });
}

const food = [];
const stays = [];
const seen = new Set();
for (const e of await overpass()) {
  const t = e.tags;
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  const name = t["name:en"] ?? t.name;
  if (lat == null || !/[a-z]/i.test(name)) continue;
  const key = `${name.toLowerCase()}@${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const item = { id: `osm-${e.type[0]}${e.id}`, name, lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
  if (t.tourism === "hotel") {
    stays.push({ ...item, stars: t.stars ?? null });
  } else {
    const veg = t["diet:vegetarian"] === "only" || /\bpure veg|\bveg\b|shakahari/i.test(name) || t.cuisine === "vegetarian";
    // Keep places with some detail, so suggestions are more likely to be real and open.
    if (!t.opening_hours && !t.cuisine && !veg) continue;
    food.push({ ...item, kind: t.amenity, veg, cuisine: t.cuisine ?? null, hours: t.opening_hours ?? null });
  }
}

await writeFile("data/places.json", JSON.stringify(places, null, 1));
await writeFile("data/food.json", JSON.stringify(food));
await writeFile("data/stays.json", JSON.stringify(stays));
console.log(`places=${places.length} food=${food.length} veg=${food.filter((f) => f.veg).length} stays=${stays.length}`);
console.log("missing:", missing.join(", ") || "none");
