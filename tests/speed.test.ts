import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlan } from "@/lib/planner";
import { PLACES } from "@/lib/places";

beforeEach(() => vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline"))));
afterEach(() => vi.unstubAllGlobals());

describe("speed", () => {
  it("plans the largest allowed day quickly", async () => {
    const started = performance.now();
    const plan = await buildPlan({
      date: "2026-12-26",
      start: { lat: 18.5308, lon: 73.8475, label: "Shivajinagar" },
      startTime: "06:00",
      endTime: "23:00",
      stops: [...PLACES].sort((a, b) => b.popularity - a.popularity).slice(0, 10).map((p) => ({ id: p.id, must: true })),
      mode: "car",
      pace: "packed",
      meals: ["breakfast", "lunch", "snack", "dinner"],
      veg: false,
      returnToStart: true,
    });
    const taken = performance.now() - started;
    console.log(`largest day: ${Math.round(taken)} ms, ${plan.visits.length} visits`);
    expect(taken).toBeLessThan(4000);
  }, 20_000);
});
