import { NextResponse } from "next/server";
import { buildPlan } from "@/lib/planner";
import { planSchema } from "@/lib/schema";
import { findPlace } from "@/lib/search";

export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 8000) return NextResponse.json({ error: "Request is too large." }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Request is not valid JSON." }, { status: 400 });
  }
  const parsed = planSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  if (!parsed.data.stops.every((s) => findPlace(s.id))) {
    return NextResponse.json({ error: "Unknown place." }, { status: 400 });
  }
  try {
    return NextResponse.json(await buildPlan(parsed.data));
  } catch (error) {
    console.error("Planning failed", error);
    return NextResponse.json({ error: "The plan could not be built. Try again." }, { status: 500 });
  }
}
