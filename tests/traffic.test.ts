import { describe, expect, it } from "vitest";
import { trafficFactor, trafficLevel, zonesOnLeg } from "@/lib/traffic";

const hinjewadi = { lat: 18.5913, lon: 73.7389 };
const wakad = { lat: 18.5987, lon: 73.7688 };
const sinhagad = { lat: 18.3663, lon: 73.7559 };

describe("traffic", () => {
  it("is heavier at weekday rush hour than late morning", () => {
    expect(trafficFactor(18 * 60, false)).toBeGreaterThan(trafficFactor(11 * 60, false));
  });
  it("treats weekend mornings as lighter than weekday mornings", () => {
    expect(trafficFactor(9 * 60, true)).toBeLessThan(trafficFactor(9 * 60, false));
  });
  it("never lets a later departure arrive earlier for legs up to two hours", () => {
    for (const weekend of [true, false])
      for (let t = 0; t < 1440; t++)
        expect(t + 1 + 120 * trafficFactor(t + 1, weekend)).toBeGreaterThanOrEqual(t + 120 * trafficFactor(t, weekend));
  });
  it("turns a congestion ratio into a level", () => {
    expect([1, 1.34, 1.35, 1.74, 1.75].map(trafficLevel)).toEqual(["clear", "clear", "slow", "slow", "heavy"]);
  });
  it("flags known bottlenecks near a leg", () => {
    expect(zonesOnLeg(hinjewadi, wakad).map((z) => z.name)).toContain("Hinjewadi IT Park");
    expect(zonesOnLeg(sinhagad, { lat: 18.37, lon: 73.76 })).toEqual([]);
  });
});
