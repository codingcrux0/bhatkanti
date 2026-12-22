import { describe, expect, it } from "vitest";
import { km } from "@/lib/geo";
import { parseHours } from "@/lib/hours";
import { findPlace, search } from "@/lib/search";

const centre = { lat: 18.5308, lon: 73.8475 };

describe("search", () => {
  it("puts the curated sight first for a partial name", () => expect(search("shaniw", centre)[0].id).toBe("shaniwar-wada"));
  it("lists the closest places when asked for a kind", () => {
    const found = search("petrol pump", centre);
    expect(found.length).toBe(8);
    const distances = found.map((f) => km(centre, f));
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(found.every((f) => f.kind === "petrol pump")).toBe(true);
  });
  it("understands everyday words and Marathi names", () => {
    expect(search("medical", centre)[0].kind).toBe("pharmacy");
    expect(search("शनिवार", centre).length).toBeGreaterThan(0);
  });
  it("puts the area itself before places inside it, whichever spelling is typed", () => {
    expect(search("hinjewadi", centre)[0].kind).toMatch(/locality|village|town/);
    expect(search("kothrud", centre)[0].kind).toMatch(/locality|village|town/);
  });
  it("finds a college by its short name, with or without the city", () => {
    for (const q of ["vit", "vit pune"]) expect(search(q, centre)[0].name).toMatch(/Vishwakarma Institute of Technology/);
  });
  it("shows a site the map holds twice only once", () => {
    expect(search("airport", centre).filter((s) => s.name === "Pune International Airport")).toHaveLength(1);
  });
  it("puts each pinned place first for every one of its short names", async () => {
    const pinned = (await import("@data/pinned.json")).default as [string, string, string, string[]][];
    for (const [id, name, , short] of pinned) for (const q of short) expect(search(q, centre)[0], `${q} → ${name}`).toMatchObject({ id, name });
  });
  it("returns nothing for blank or unknown text", () => {
    expect(search("  ", centre)).toEqual([]);
    expect(search("zzzzqqq", centre)).toEqual([]);
  });
  it("gives every searched place hours the planner can read", () => {
    for (const hit of search("restaurant", centre)) expect(parseHours(findPlace(hit.id)!.hours)).not.toBeNull();
    expect(findPlace("n0")).toBeNull();
  });
});
