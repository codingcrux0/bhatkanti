import { expect, it } from "vitest";
import { busiest } from "@/lib/busy";

it("keeps the crowded stretch inside opening hours", () => {
  expect(busiest("heritage", "08:00-18:30", 0)).toBe("16:00–18:00");
  expect(busiest("temple", "06:00-13:00,17:00-23:00", 0)).toBe("18:00–20:00");
  expect(busiest("mall", "11:00-19:00", 5)).toBe("16:00–19:00");
  expect(busiest("museum", "Mo off; Tu-Su 10:00-17:00", 0)).toBeNull();
  expect(busiest("college", null, 0)).toBeNull();
});
