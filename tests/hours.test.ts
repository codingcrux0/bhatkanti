import { describe, expect, it } from "vitest";
import { parseHours, earliestStart, openStatus } from "@/lib/hours";
import places from "@data/places.json";

describe("parseHours", () => {
  it("applies a plain range to every day", () => {
    expect(parseHours("08:00-18:30")![0]).toEqual([[480, 1110]]);
    expect(parseHours("08:00-18:30")![6]).toEqual([[480, 1110]]);
  });
  it("handles closed days and split sessions", () => {
    const w = parseHours("Mo,Tu,Th-Su 09:30-12:00,16:00-19:00; We off")!;
    expect(w[2]).toEqual([]);
    expect(w[3]).toEqual([[570, 720], [960, 1140]]);
  });
  it("carries past midnight and supports 24/7", () => {
    expect(parseHours("18:00-01:00")![0]).toEqual([[1080, 1500]]);
    expect(parseHours("24/7")![3]).toEqual([[0, 1440]]);
  });
  it("returns null rather than guessing on unsupported syntax", () => {
    for (const bad of ["sunrise-sunset", "Mo-Fr 09:00+", "PH off", ""]) expect(parseHours(bad)).toBeNull();
  });
  it("parses every curated place", () => {
    for (const p of places) expect(parseHours(p.hours), p.id).not.toBeNull();
  });
});

describe("earliestStart", () => {
  const split: [number, number][] = [[570, 720], [960, 1140]];
  it("waits for opening", () => expect(earliestStart(split, 500, 30)).toBe(570));
  it("moves to the next session when the visit does not fit", () => expect(earliestStart(split, 700, 30)).toBe(960));
  it("returns null when nothing fits", () => expect(earliestStart(split, 1130, 30)).toBeNull());
});

describe("openStatus", () => {
  it("reports open and closed", () => {
    expect(openStatus("08:00-18:30", 0, 600)).toBe("open");
    expect(openStatus("08:00-18:30", 0, 1200)).toBe("closed");
    expect(openStatus("sunrise-sunset", 0, 600)).toBe("unknown");
  });
});
