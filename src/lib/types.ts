export type LatLon = { lat: number; lon: number };

export type Place = LatLon & {
  id: string;
  name: string;
  category: string;
  area: string;
  note: string;
  outdoor: boolean;
  minutes: number;
  popularity: number;
  hours: string;
  hoursVerified: boolean;
};

export type Suggestion = LatLon & { id: string; name: string; kind: string; area: string };

/** `spot` describes a searched place; curated places are known by id alone. */
export type Stop = { id: string; must: boolean; spot?: LatLon & { name: string; area: string } };

export type Food = LatLon & {
  id: string;
  name: string;
  kind: string;
  veg: boolean;
  cuisine: string | null;
  hours: string | null;
};

export type Stay = LatLon & { id: string; name: string; stars: string | null };

export type RoadMode = "car" | "bike" | "auto";
export type Mode = RoadMode | "transit";
export type Pace = "relaxed" | "normal" | "packed";
export type Meal = "breakfast" | "lunch" | "snack" | "dinner";

export type PlanRequest = {
  date: string;
  start: LatLon & { label: string };
  startTime: string;
  endTime: string;
  stops: Stop[];
  mode: Mode;
  pace: Pace;
  meals: Meal[];
  veg: boolean;
  returnToStart: boolean;
  /** Visit in the order listed, not the quickest order. */
  keepOrder?: boolean;
};

/** `ride` is how to go by bus and metro, when that is the way of travelling. */
export type Leg = { km: number; minutes: number; zones: string[]; ride?: string };

export type Visit = LatLon & {
  id: string;
  name: string;
  kind: "place" | "meal";
  meal?: Meal;
  area: string;
  leg: Leg;
  arrive: string;
  begin: string;
  leave: string;
  waitMinutes: number;
  hours: string | null;
  hoursVerified: boolean;
  outdoor: boolean;
};

export type Plan = {
  request: PlanRequest;
  visits: Visit[];
  returnLeg: Leg | null;
  endTime: string;
  totalKm: number;
  travelMinutes: number;
  dropped: { id: string; name: string; reason: string }[];
  alerts: { kind: "traffic" | "weather" | "hours" | "departure" | "info"; text: string }[];
  trafficSource: "live" | "estimated";
  routingSource: "roads" | "straight-line";
  geometry: [number, number][];
  /** Parts of the geometry done on foot. */
  walks?: [number, number][][];
};
