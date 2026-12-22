/** Ranks places you might like, using what you have planned before on this device. */
import { PLACES } from "./places";
import { km } from "./geo";
import { parseHours } from "./hours";
import { weekday } from "./time";
import type { LatLon, Place } from "./types";

export type Audience = "local" | "visitor";
export type Suggestion = { place: Place; reason: string; score: number };

export function suggest(options: {
  history: string[];
  audience: Audience;
  date: string;
  from: LatLon;
  category?: string;
  limit?: number;
}): Suggestion[] {
  const { history, audience, date, from, category, limit = 12 } = options;
  const day = weekday(date);
  const seen = new Set(history);
  const liked = new Map<string, number>();
  for (const id of history) {
    const p = PLACES.find((x) => x.id === id);
    if (p) liked.set(p.category, (liked.get(p.category) ?? 0) + 1);
  }

  return PLACES.filter((p) => (!category || p.category === category) && parseHours(p.hours)![day].length > 0)
    .map((place) => {
      const taste = history.length ? (liked.get(place.category) ?? 0) / history.length : 0;
      const distance = km(from, place);
      // Visitors get the landmarks first; locals get places they have not been to.
      const fame = audience === "visitor" ? place.popularity * 2 : place.popularity * 0.6;
      const fresh = seen.has(place.id) ? -6 : audience === "local" ? 2 : 0;
      const score = fame + fresh + taste * 6 - distance * 0.12;
      const reason = seen.has(place.id)
        ? "You have planned this before."
        : taste >= 0.25
          ? `You often pick ${place.category} places.`
          : audience === "visitor" && place.popularity >= 4
            ? "A Pune landmark."
            : distance < 5
              ? "Close to your starting point."
              : audience === "local"
                ? "Somewhere you have not planned yet."
                : "Worth a visit.";
      return { place, reason, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
