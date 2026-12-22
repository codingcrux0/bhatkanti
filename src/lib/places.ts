/** Curated places only, so the browser bundle does not carry the food list. */
import places from "@data/places.json";
import type { Place } from "./types";

export const PLACES = places as Place[];
export const placeById = new Map(PLACES.map((p) => [p.id, p]));
