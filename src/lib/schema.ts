import { z } from "zod";
import { placeById } from "./places";
import { inBounds } from "./geo";
import { toMinutes } from "./time";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:30.");

export const planSchema = z
  .object({
    date: z.iso.date(),
    start: z
      .object({ lat: z.number(), lon: z.number(), label: z.string().max(80) })
      .refine(inBounds, "The starting point must be inside Pune or PCMC."),
    startTime: clock,
    endTime: clock,
    stops: z
      .array(
        z.object({
          id: z.string().max(60),
          must: z.boolean(),
          spot: z
            .object({ name: z.string().max(80), area: z.string().max(160), lat: z.number(), lon: z.number() })
            .refine(inBounds, "Every place must be inside Pune or PCMC.")
            .optional(),
        }).refine((s) => s.spot || placeById.has(s.id), "Unknown place."),
      )
      .min(1, "Pick at least one place.")
      .max(10, "Pick at most 10 places for one day.")
      .refine((s) => new Set(s.map((x) => x.id)).size === s.length, "Each place can appear only once."),
    mode: z.enum(["car", "bike", "auto", "transit"]),
    pace: z.enum(["relaxed", "normal", "packed"]),
    meals: z.array(z.enum(["breakfast", "lunch", "snack", "dinner"])).max(4),
    veg: z.boolean(),
    returnToStart: z.boolean(),
    keepOrder: z.boolean().optional(),
  })
  .refine((r) => toMinutes(r.endTime) > toMinutes(r.startTime), "The end time must be after the start time.");
