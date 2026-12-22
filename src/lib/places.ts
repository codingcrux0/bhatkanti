/** Curated places only, so the browser bundle does not carry the food list. */
import places from "@data/places.json";
import type { Place } from "./types";

export const PLACES = places as Place[];
export const placeById = new Map(PLACES.map((p) => [p.id, p]));

/** Common starting points. */
export const AREAS = [
  { label: "Shivajinagar", lat: 18.5308, lon: 73.8475 },
  { label: "Pune Station", lat: 18.5286, lon: 73.8743 },
  { label: "Kothrud", lat: 18.5074, lon: 73.8077 },
  { label: "Viman Nagar", lat: 18.5679, lon: 73.9143 },
  { label: "Hadapsar", lat: 18.5089, lon: 73.9259 },
  { label: "Katraj", lat: 18.4575, lon: 73.8677 },
  { label: "Aundh", lat: 18.558, lon: 73.8075 },
  { label: "Hinjewadi", lat: 18.5913, lon: 73.7389 },
  { label: "Pimpri", lat: 18.6279, lon: 73.8009 },
  { label: "Chinchwad", lat: 18.6448, lon: 73.7998 },
  { label: "Nigdi", lat: 18.6517, lon: 73.7707 },
];
