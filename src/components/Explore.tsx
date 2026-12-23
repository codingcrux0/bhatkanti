"use client";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PLACES } from "@/lib/places";
import { cardData } from "./HoverCard";
import { useHydrated, useStored, write } from "@/lib/storage";
import { suggest, type Audience } from "@/lib/suggest";
import { nowInPune } from "@/lib/time";

const CATEGORIES = [...new Set(PLACES.map((p) => p.category))].sort();
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function Explore() {
  const hydrated = useHydrated();
  const history = useStored("history");
  const picks = useStored("picks");
  const [audience, setAudience] = useState<Audience>("local");
  const [category, setCategory] = useState("");
  const list = hydrated
    ? suggest({ history, audience, category, date: nowInPune().date, from: { lat: 18.5308, lon: 73.8475 } })
    : [];

  const toggle = (id: string) =>
    write("picks", picks.includes(id) ? picks.filter((p) => p !== id) : [...picks, id].slice(0, 10));

  return (
    <main className="page">
      <h1>Explore</h1>
      <p className="muted">
        {history.length ? "Ordered using the places you have planned on this device." : "Plan a day or two and these will adapt to your taste."} Only places open today are shown.
      </p>
      <div className="segmented" role="group" aria-label="Who is exploring">
        <button type="button" aria-pressed={audience === "local"} onClick={() => setAudience("local")}>I live here</button>
        <button type="button" aria-pressed={audience === "visitor"} onClick={() => setAudience("visitor")}>I am visiting</button>
      </div>
      <div className="chips">
        <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>All</button>
        {CATEGORIES.map((c) => (
          <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{cap(c)}</button>
        ))}
      </div>
      <ul className="cards">
        {list.map(({ place, reason }) => (
          <li key={place.id} data-card={cardData(place)}>
            <span className="tag">{cap(place.category)} · {place.area}</span>
            <h2>{place.name}</h2>
            <p>{place.note}</p>
            <p className="muted">{reason}</p>
            <button type="button" className="ghost" aria-pressed={picks.includes(place.id)} onClick={() => toggle(place.id)}>
              {picks.includes(place.id) ? <><Check size={16} aria-hidden /> Added</> : <><Plus size={16} aria-hidden /> Add to plan</>}
            </button>
          </li>
        ))}
      </ul>
      {picks.length > 0 && (
        <Link className="primary floating" href="/">Plan {picks.length} {picks.length === 1 ? "place" : "places"}</Link>
      )}
    </main>
  );
}
