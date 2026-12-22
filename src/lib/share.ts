/** A share link carries the request, so whoever opens it gets fresh timings. */
import { planSchema } from "./schema";
import type { PlanRequest } from "./types";

export const encodeRequest = (r: PlanRequest) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(r))))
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
