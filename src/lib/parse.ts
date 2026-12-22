/** Turns a sentence like "Sinhagad and Saras Baug, veg lunch, back by 8pm" into form fields. */
import { PLACES } from "./places";
import type { PlanRequest } from "./types";

export type Parsed = Partial<Pick<PlanRequest, "startTime" | "endTime" | "mode" | "pace" | "meals" | "veg">> & {
  placeIds: string[];
};

// Words too common to identify a place on their own.
const GENERIC = new Set(["garden", "temple", "museum", "mall", "dam", "fort", "hill", "lake", "park", "the", "sant", "national", "city", "raja", "mahatma", "gatha", "prati", "cultural"]);

const simple = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function aliases(name: string, id: string) {
  const words = simple(name).split(" ");
  const out = [simple(name), id.replaceAll("-", " ")];
  const distinctive = words.find((w) => w.length > 3 && !GENERIC.has(w));
  if (distinctive) out.push(distinctive);
  return out;
}

function clock(hour: string, minute: string | undefined, half: string | undefined, fallbackPm: boolean) {
  let h = Number(hour);
  if (h > 23) return undefined;
  if (half === "pm" && h < 12) h += 12;
  else if (half === "am" && h === 12) h = 0;
  else if (!half && fallbackPm && h < 12) h += 12;
  return `${String(h).padStart(2, "0")}:${minute ?? "00"}`;
}

export function parseRequest(text: string): Parsed {
  const t = simple(text.replace(/(\d):(\d\d)/g, "$1h$2"));
  const padded = ` ${t} `;
  const out: Parsed = { placeIds: [] };

  const hits = PLACES.map((p) => {
    const found = aliases(p.name, p.id).map((a) => padded.indexOf(` ${a} `)).filter((i) => i >= 0);
    return { id: p.id, at: found.length ? Math.min(...found) : -1 };
  }).filter((h) => h.at >= 0);
  out.placeIds = hits.sort((a, b) => a.at - b.at).map((h) => h.id).slice(0, 10);

  const time = "(\\d{1,2})(?:h(\\d\\d))? ?(am|pm)?";
  const start = new RegExp(`\\b(?:from|start(?:ing)?(?: at)?|leav(?:e|ing) at) ${time}\\b`).exec(t);
  const end = new RegExp(`\\b(?:by|till|until|before|back at|end at) ${time}\\b`).exec(t);
  if (start) out.startTime = clock(start[1], start[2], start[3], false);
  if (end) out.endTime = clock(end[1], end[2], end[3], true);

  if (/\b(bike|scooter|two wheeler|motorcycle)\b/.test(t)) out.mode = "bike";
  else if (/\b(auto|rickshaw)\b/.test(t)) out.mode = "auto";
  else if (/\b(car|cab|drive|driving)\b/.test(t)) out.mode = "car";

  if (/\b(relaxed|relaxing|slow|chill|leisurely|elderly|parents)\b/.test(t)) out.pace = "relaxed";
  else if (/\b(packed|quick|rushed|as much as)\b/.test(t)) out.pace = "packed";

  const meals = (["breakfast", "lunch", "snack", "dinner"] as const).filter((m) => new RegExp(`\\b${m}s?\\b`).test(t));
  if (meals.length) out.meals = meals;
  if (/\b(veg|vegetarian)\b/.test(t) && !/\bnon veg/.test(t)) out.veg = true;
  return out;
}
