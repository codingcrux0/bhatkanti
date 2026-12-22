import { describe, expect, it } from "vitest";
import { distance, instruction, progress } from "@/lib/nav";

const step = (type: string, modifier?: string, name = "", exit?: number) => ({ distance: 0, name, maneuver: { type, modifier, exit } });

describe("turn-by-turn", () => {
  it("words each kind of turn", () => {
    expect(instruction(step("turn", "left", "FC Road"))).toBe("Turn left onto FC Road");
    expect(instruction(step("turn", "sharp right"))).toBe("Turn sharp right");
    expect(instruction(step("fork", "slight left"))).toBe("Keep left");
    expect(instruction(step("new name", "straight", "JM Road"))).toBe("Continue straight onto JM Road");
    expect(instruction(step("roundabout", "right", "", 2))).toBe("At the roundabout, take the second exit");
    expect(instruction(step("turn", "uturn"))).toBe("Make a U-turn");
    expect(instruction(step("arrive"))).toBe("You have arrived");
  });
  it("measures how far along and how far off the line a position is", () => {
    const line: [number, number][] = [[73.85, 18.5], [73.85, 18.51], [73.86, 18.51]];
    const mid = progress(line, { lat: 18.505, lon: 73.85 });
    expect(mid.off).toBeLessThan(1);
    expect(mid.along).toBeCloseTo(556, -1);
    expect(mid.left).toBeCloseTo(mid.total - mid.along, 5);
    expect(progress(line, { lat: 18.505, lon: 73.851 }).off).toBeCloseTo(105, -1);
    expect(progress(line, { lat: 18.51, lon: 73.87 }).left).toBe(0);
  });
  it("writes distances in metres, then kilometres", () => {
    expect(distance(4)).toBe("10 m");
    expect(distance(347)).toBe("350 m");
    expect(distance(1530)).toBe("1.5 km");
  });
});
