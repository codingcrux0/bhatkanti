/** A share link carries the request, so whoever opens it gets fresh timings. */
import { AREAS } from "./places";
import { planSchema } from "./schema";
import type { PlanRequest } from "./types";

export const MY_LOCATION = "My location";

/** A live position stays out of links. Whoever opens one starts from where they are. */
export const encodeRequest = (r: PlanRequest) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(
    r.start.label === MY_LOCATION ? { ...r, start: { lat: AREAS[0].lat, lon: AREAS[0].lon, label: "" } } : r,
  ))))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export function decodeRequest(text: string): PlanRequest | null {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const parsed = planSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
