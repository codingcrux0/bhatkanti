import { describe, expect, it } from "vitest";
import { decodeRequest, encodeRequest } from "@/lib/share";
import type { PlanRequest } from "@/lib/types";

const request: PlanRequest = {
  date: "2026-12-26", start: { lat: 18.52, lon: 73.85, label: "शिवाजीनगर" }, startTime: "09:00", endTime: "18:00",
  stops: [{ id: "aga-khan", must: true }], mode: "bike", pace: "normal", meals: [], veg: false, returnToStart: false,
};

describe("share links", () => {
  it("round-trips, including non-English labels", () => expect(decodeRequest(encodeRequest(request))).toEqual(request));
  it("rejects rubbish and tampered input", () => {
    expect(decodeRequest("not-a-link")).toBeNull();
    expect(decodeRequest(encodeRequest({ ...request, stops: [] }))).toBeNull();
  });
});
