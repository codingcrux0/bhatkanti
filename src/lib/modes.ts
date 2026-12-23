import type { RoadMode } from "./types";

// Two-wheelers filter through traffic; autos are slower than cars.
export const MODE: Record<RoadMode, { speed: number; traffic: number; parking: number }> = {
  car: { speed: 1, traffic: 1, parking: 8 },
  bike: { speed: 1.05, traffic: 0.6, parking: 3 },
  auto: { speed: 1.15, traffic: 1, parking: 3 },
};
