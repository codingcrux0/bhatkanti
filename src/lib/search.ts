/** Server-side search over every named place in the city. */
import pinned from "@data/pinned.json";
import rows from "@data/search.json";
import { km } from "./geo";
import { parseHours } from "./hours";
import { AREAS, PLACES, placeById } from "./places";
import type { LatLon, Place, Suggestion } from "./types";

type Entry = Suggestion & { hours: string; name_: string; words: string; curated: boolean; short?: string[] };

const normal = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

const MINOR = new Set(["of", "and", "for", "the", "s"]);
/** "College of Engineering Pune" is also "coep". */
const initials = (name: string) => normal(name).split(" ").filter((w) => !MINOR.has(w)).map((w) => w[0]).join("");

const entry = (e: Suggestion, hours: string, alt: string, curated: boolean): Entry => {
  const short = ["college", "university", "school", "hospital"].includes(e.kind) ? initials(e.name) : "";
  const name_ = normal(short.length > 2 ? `${e.name} ${short}` : e.name);
  return { ...e, hours, curated, name_, words: ` ${name_} ${normal(`${alt} ${e.kind} ${e.area}`)}` };
};

const ENTRIES: Entry[] = [
  ...PLACES.map((p) => entry({ id: p.id, name: p.name, kind: p.category, area: p.area, lat: p.lat, lon: p.lon }, p.hours, "", true)),
  ...(rows as [string, string, string, string, number, number, string, string][]).map(
    ([id, name, kind, area, lat, lon, hours, alt]) => entry({ id, name, kind, area, lat, lon }, hours, alt, false),
  ),
];
// Well-known areas the map has no locality point for.
const mapped = new Set(ENTRIES.filter((e) => e.kind === "locality" || e.kind === "village").map((e) => e.name_));
for (const a of AREAS) {
  if (!mapped.has(normal(a.label))) {
    ENTRIES.push(entry({ id: `area-${normal(a.label).replace(" ", "-")}`, name: a.label, kind: "locality", area: "", lat: a.lat, lon: a.lon },
      "", a.label === "Hinjewadi" ? "Hinjawadi" : "", false));
  }
}
const byId = new Map(ENTRIES.map((e) => [e.id, e]));

// The map names big institutions inconsistently, so the main ones are pinned by hand.
for (const [id, name, kind, short] of pinned as [string, string, string, string[]][]) {
  const e = byId.get(id);
  if (e) Object.assign(e, entry({ ...e, name, kind }, e.hours, short.join(" "), true), { short });
}
const KINDS = new Set(ENTRIES.map((e) => e.kind));

// What people type, mapped to what the map calls it.
const ALIASES: Record<string, string> = {
  "petrol": "petrol pump", "fuel": "petrol pump", "medical": "pharmacy", "chemist": "pharmacy",
  "atms": "atm", "hospitals": "hospital", "restaurants": "restaurant", "hotels": "hotel", "toilet": "toilets",
};

// Spellings people use that differ from the map's.
const SPELLINGS: Record<string, string> = { hinjewadi: "hinjawadi" };
/** Among equally good names, an area or road is more likely meant than a business inside it. */
const WEIGHT: Record<string, number> = {
  locality: -0.45, village: -0.45, town: -0.45, university: -0.4, college: -0.4, aerodrome: -0.4,
  station: -0.3, mall: -0.3, road: -0.1,
};
/** Everything here is in Pune, so these words narrow nothing down. */
const FILLER = new Set(["pune", "pcmc"]);

export function search(query: string, near: LatLon, limit = 8): Suggestion[] {
  const typed = normal(query);
  if (!typed) return [];
  const pin = ENTRIES.filter((e) => e.short?.includes(typed));
  const meant = typed.split(" ").filter((t) => !FILLER.has(t)).join(" ") || typed;
  const q = ALIASES[meant] ?? meant.split(" ").map((t) => SPELLINGS[t] ?? t).join(" ");
  const tokens = q.split(" ").map((t) => ` ${t}`);
  const category = KINDS.has(q);
  const found: { e: Entry; rank: number; d: number }[] = [];
  for (const e of ENTRIES) {
    if (!tokens.every((t) => e.words.includes(t))) continue;
    let rank: number;
    // Asking for a kind of place means "the closest ones".
    if (category) rank = e.kind === q ? 0 : 1;
    else {
      const name = ` ${e.name_} `;
      // A whole word ("VIT") beats the start of a longer one ("Vitthalwadi").
      rank = e.name_ === q ? 0 : name.includes(` ${q} `) ? 1 : name.startsWith(` ${q}`) ? 2 : tokens.every((t) => name.includes(t)) ? 3 : 4;
    }
    if (!category) rank += e.curated ? -0.5 : (WEIGHT[e.kind] ?? 0);
    if (pin.includes(e) || e.short?.includes(q)) rank = -1;
    found.push({ e, rank, d: km(near, e) });
  }
  // The map often holds one large site several times over; show it once.
  const shown: Entry[] = [];
  for (const { e } of found.sort((a, b) => a.rank - b.rank || a.d - b.d)) {
    if (!shown.some((s) => s.name === e.name && s.kind === e.kind && km(s, e) < 1)) shown.push(e);
    if (shown.length === limit) break;
  }
  return shown.map(({ id, name, kind, area, lat, lon }) => ({ id, name, kind, area, lat, lon }));
}

const MINUTES: Record<string, number> = {
  "restaurant": 60, "cafe": 40, "fast food": 30, "hospital": 45, "atm": 10, "petrol pump": 10, "bank": 30,
  "cinema": 150, "mall": 90, "park": 45, "place of worship": 30, "road": 15,
};
/** Most map entries list no hours, so assume a normal day rather than blocking the plan. */
const USUAL_HOURS = "06:00-23:00";

export function findPlace(id: string): Place | null {
  const curated = placeById.get(id);
  if (curated) return curated;
  const e = byId.get(id);
  if (!e) return null;
  return {
    id, name: e.name, category: e.kind, area: e.area || e.kind, note: "", lat: e.lat, lon: e.lon,
    outdoor: e.kind === "park", minutes: MINUTES[e.kind] ?? 30, popularity: 0,
    hours: e.hours && parseHours(e.hours) ? e.hours : USUAL_HOURS, hoursVerified: false,
  };
}
