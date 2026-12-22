import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlan } from "@/lib/planner";
import { planSchema } from "@/lib/schema";
import { toMinutes } from "@/lib/time";
import type { PlanRequest } from "@/lib/types";

const request: PlanRequest = {
  date: "2026-12-26",
  start: { lat: 18.5308, lon: 73.8475, label: "Shivajinagar" },
  startTime: "09:00",
  endTime: "20:00",
  stops: ["shaniwar-wada", "aga-khan", "saras-baug"].map((id) => ({ id, must: true })),
  mode: "car",
  pace: "normal",
  meals: ["lunch"],
  veg: true,
  returnToStart: true,
};

// Every outside service is down unless a test says otherwise.
beforeEach(() => vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline"))));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("buildPlan", () => {
  it("still returns a usable plan when routing, traffic and weather are all down", async () => {
    const plan = await buildPlan(request);
    expect(plan.routingSource).toBe("straight-line");
    expect(plan.trafficSource).toBe("estimated");
    expect(plan.visits.filter((v) => v.kind === "place")).toHaveLength(3);
    expect(plan.visits.filter((v) => v.meal === "lunch")).toHaveLength(1);
    expect(toMinutes(plan.endTime)).toBeLessThanOrEqual(toMinutes("20:00"));
  });

  it("keeps each visit in order and lunch in its window", async () => {
    const plan = await buildPlan(request);
    let clock = toMinutes(request.startTime);
    for (const v of plan.visits) {
      expect(toMinutes(v.arrive)).toBeGreaterThanOrEqual(clock);
      expect(toMinutes(v.begin)).toBeGreaterThanOrEqual(toMinutes(v.arrive));
      clock = toMinutes(v.leave);
    }
    const lunch = plan.visits.find((v) => v.meal === "lunch")!;
    expect(toMinutes(lunch.begin)).toBeGreaterThanOrEqual(720);
    expect(toMinutes(lunch.begin)).toBeLessThanOrEqual(870);
  });

  it("explains what it had to leave out", async () => {
    const monday = await buildPlan({ ...request, date: "2026-12-28", stops: [{ id: "science-park", must: true }] });
    expect(monday.dropped).toEqual([{ id: "science-park", name: "PCMC Science Park", reason: "Closed on this day." }]);
    const short = await buildPlan({ ...request, endTime: "10:00", meals: [] });
    expect(short.dropped.length).toBeGreaterThan(0);
  });

  it("uses live traffic when a key is configured", async () => {
    vi.stubEnv("TOMTOM_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      if (String(url).includes("tomtom")) return Response.json({ routes: [{ summary: { travelTimeInSeconds: 600 } }] });
      throw new Error("offline");
    }));
    const plan = await buildPlan(request);
    expect(plan.trafficSource).toBe("live");
    // Ten minutes of driving plus car parking.
    expect(plan.visits[0].leg.minutes).toBe(18);
  });
});

describe("searched places", () => {
  it("plans a day around any place on the map", async () => {
    const { search } = await import("@/lib/search");
    const hit = search("hospital", request.start)[0];
    const stop = { id: hit.id, must: true, spot: { name: hit.name, area: hit.area, lat: hit.lat, lon: hit.lon } };
    const parsed = planSchema.parse({ ...request, stops: [stop], meals: [] });
    const plan = await buildPlan(parsed);
    expect(plan.visits.map((v) => v.id)).toEqual([hit.id]);
  });
});

describe("planSchema", () => {
  it("accepts a normal request", () => expect(planSchema.safeParse(request).success).toBe(true));
  it.each([
    ["outside Pune", { start: { lat: 19.07, lon: 72.87, label: "Mumbai" } }],
    ["end before start", { endTime: "08:00" }],
    ["unknown place", { stops: [{ id: "taj-mahal", must: true }] }],
    ["duplicate place", { stops: [{ id: "aga-khan", must: true }, { id: "aga-khan", must: false }] }],
    ["no places", { stops: [] }],
    ["bad date", { date: "2026-02-31" }],
  ])("rejects %s", (_, patch) => expect(planSchema.safeParse({ ...request, ...patch }).success).toBe(false));
});

describe("meal candidates", () => {
  it("offers food near each part of the day", async () => {
    const { mealCandidates } = await import("@/lib/planner");
    const anchors = [{ lat: 18.5195, lon: 73.8553 }, { lat: 18.6279, lon: 73.8009 }];
    const found = mealCandidates("lunch", anchors, false, 5, new Set());
    const { km } = await import("@/lib/geo");
    for (const a of anchors) expect(Math.min(...found.map((f) => km(a, f)))).toBeLessThan(3);
  });
});
