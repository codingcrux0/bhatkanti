import { expect, it } from "vitest";
import { closingLine } from "@/lib/hours";

it("says when a place closes or next opens", () => {
  expect(closingLine("09:00-13:00,16:00-20:00", 0, 600)).toBe("Open now · closes 13:00");
  expect(closingLine("09:00-13:00,16:00-20:00", 0, 840)).toBe("Closed now · opens 16:00");
  expect(closingLine("09:00-18:00", 0, 1200)).toBe("Closed for today");
  expect(closingLine("Mo,Tu 09:30-17:30; We off", 2, 600)).toBe("Closed today");
  expect(closingLine("18:00-02:00", 1, 60)).toBe("Open now · closes 02:00");
  expect(closingLine("24/7", 3, 5)).toBe("Open 24 hours");
  expect(closingLine(null, 0, 600)).toBe("Hours not listed");
});
