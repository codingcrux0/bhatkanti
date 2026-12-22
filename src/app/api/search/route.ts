import { NextResponse } from "next/server";
import { inBounds } from "@/lib/geo";
import { search } from "@/lib/search";

const CENTRE = { lat: 18.5308, lon: 73.8475 };

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q") ?? "";
  if (q.length > 80) return NextResponse.json({ error: "Search is too long." }, { status: 400 });
  const at = { lat: Number(params.get("lat")), lon: Number(params.get("lon")) };
  return NextResponse.json(search(q, inBounds(at) ? at : CENTRE));
}
