import { describe, expect, it } from "vitest";
import { parseRequest } from "@/lib/parse";

describe("parseRequest", () => {
  it("reads places in order, times, diet, meals and mode", () => {
    const r = parseRequest("Sinhagad then Shaniwar Wada on my bike, veg lunch, start at 7:30 and back by 8pm");
    expect(r.placeIds).toEqual(["sinhagad", "shaniwar-wada"]);
    expect(r).toMatchObject({ mode: "bike", veg: true, meals: ["lunch"], startTime: "07:30", endTime: "20:00" });
  });
  it("treats a bare end hour as evening", () => {
    expect(parseRequest("Aga Khan Palace till 6").endTime).toBe("18:00");
  });
  it("does not match generic words or non-veg as veg", () => {
    const r = parseRequest("a nice garden and temple, non veg dinner");
    expect(r.placeIds).toEqual([]);
    expect(r.veg).toBeUndefined();
  });
  it("copes with empty and hostile input", () => {
    expect(parseRequest("").placeIds).toEqual([]);
    expect(parseRequest("<script>alert(1)</script> by 99pm").endTime).toBeUndefined();
  });
});
