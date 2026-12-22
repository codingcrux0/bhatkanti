import { describe, expect, it } from "vitest";
import { suggest } from "@/lib/suggest";

const base = { date: "2026-12-26", from: { lat: 18.52, lon: 73.855 } };

describe("suggest", () => {
  it("leans towards categories from history and pushes repeats down", () => {
    const out = suggest({ ...base, audience: "local", history: ["dagdusheth", "kasba-ganpati"] });
    expect(out[0].place.category).toBe("temple");
    expect(out.map((s) => s.place.id)).not.toContain("dagdusheth");
  });
  it("leads with landmarks for visitors", () => {
    expect(suggest({ ...base, audience: "visitor", history: [] })[0].place.popularity).toBe(5);
  });
  it("hides places closed that day", () => {
    const monday = suggest({ ...base, date: "2026-12-28", audience: "local", history: [], limit: 100 });
    expect(monday.map((s) => s.place.id)).not.toContain("science-park");
  });
});
