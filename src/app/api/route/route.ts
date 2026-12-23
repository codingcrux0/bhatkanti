import { NextResponse } from "next/server";
import { z } from "zod";
import { inBounds } from "@/lib/geo";
import { getRoute } from "@/lib/routing";
import { nowInPune, toMinutes } from "@/lib/time";
import { transitRoute } from "@/lib/transit-route";

const point = z.object({ lat: z.number(), lon: z.number() }).refine(inBounds);
const schema = z.object({ from: point, to: point, mode: z.enum(["car", "bike", "auto", "transit"]) });

// POST, so that a live position never lands in an address or an access log.
export async function POST(request: Request) {
  const body = await request.text();
  let json: unknown = null;
  try {
    if (body.length <= 500) json = JSON.parse(body);
  } catch {
    // Left as null, which the schema rejects.
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Directions work only inside Pune and PCMC." }, { status: 400 });
  const { from, to, mode } = parsed.data;
  if (mode === "transit") {
    const route = transitRoute(from, to, toMinutes(nowInPune().time));
    if (!route) return NextResponse.json({ error: "No bus or metro connects these places right now." }, { status: 404 });
    return NextResponse.json(route);
  }
  const route = await getRoute(from, to, mode);
  if (!route) return NextResponse.json({ error: "The road router is not reachable, so there are no directions right now." }, { status: 503 });
  return NextResponse.json(route);
}
