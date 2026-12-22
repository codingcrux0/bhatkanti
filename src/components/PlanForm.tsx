"use client";
import { LocateFixed, Plus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { inBounds } from "@/lib/geo";
import { parseRequest } from "@/lib/parse";
import { AREAS, placeById, PLACES } from "@/lib/places";
import type { Meal, PlanRequest, Suggestion } from "@/lib/types";
import { PlaceBox } from "./PlaceBox";

const MEALS: Meal[] = ["breakfast", "lunch", "snack", "dinner"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const POPULAR = [...PLACES].sort((a, b) => b.popularity - a.popularity);
const SHORTCUTS = ["Restaurant", "Cafe", "Petrol pump", "ATM", "Hospital", "Pharmacy", "Mall", "Cinema"];
const AREA_SUGGESTIONS = AREAS.map((a) => ({ id: a.label, name: a.label, kind: "locality", area: "", lat: a.lat, lon: a.lon }));

export function locate(): Promise<PlanRequest["start"]> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This device cannot share its location."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lon: coords.longitude, label: "My location" };
        if (inBounds(point)) resolve(point);
        else reject(new Error("You seem to be outside Pune and PCMC. Choose a starting area instead."));
      },
      () => reject(new Error("Location was not shared. Choose a starting area instead.")),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="segmented">
        {options.map(([key, text]) => (
          <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>
        ))}
      </div>
    </fieldset>
  );
}

export function PlanForm({ value, busy, error, onSubmit }: {
  value: PlanRequest; busy: boolean; error: string; onSubmit: (r: PlanRequest) => void;
}) {
  const [form, setForm] = useState(value);
  const [sentence, setSentence] = useState("");
  const [note, setNote] = useState("");
  const set = (patch: Partial<PlanRequest>) => setForm((f) => ({ ...f, ...patch }));
  const chosen = new Set(form.stops.map((s) => s.id));
  const popular = POPULAR.filter((p) => !chosen.has(p.id));
  const toSuggestion = (p: (typeof PLACES)[number]) => ({ ...p, kind: p.category });

  const add = (id: string, spot?: Suggestion) => {
    if (chosen.has(id)) return setNote("That place is already in your day.");
    if (form.stops.length >= 10) return setNote("A day can hold at most 10 places.");
    const extra = spot && !placeById.has(id) ? { spot: { name: spot.name, area: spot.area, lat: spot.lat, lon: spot.lon } } : {};
    set({ stops: [...form.stops, { id, must: true, ...extra }] });
    setNote("");
  };

  function fill() {
    const { placeIds, ...rest } = parseRequest(sentence);
    const merged = [...form.stops, ...placeIds.filter((id) => !chosen.has(id)).map((id) => ({ id, must: true }))].slice(0, 10);
    set({ ...rest, stops: merged });
    setNote(placeIds.length || Object.keys(rest).length ? "Filled in below. Check it before planning." : "No places or times were recognised. Add them below.");
  }

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <h1>Plan your day in Pune</h1>

      <div className="describe">
        <input aria-label="Describe your day" placeholder="Sinhagad and Saras Baug, veg lunch, back by 8pm"
          value={sentence} maxLength={300} onChange={(e) => setSentence(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); fill(); } }} />
        <button type="button" className="ghost" onClick={fill} disabled={!sentence.trim()}>
          <Sparkles size={16} aria-hidden /> Fill in
        </button>
      </div>

      <fieldset className="field">
        <legend>Places</legend>
        <ul className="chosen">
          {form.stops.map((stop) => {
            const place = placeById.get(stop.id) ?? stop.spot!;
            return (
              <li key={stop.id}>
                <span><strong>{place.name}</strong><small>{place.area}</small></span>
                <button type="button" className="toggle" aria-pressed={stop.must}
                  onClick={() => set({ stops: form.stops.map((s) => (s.id === stop.id ? { ...s, must: !s.must } : s)) })}>
                  {stop.must ? "Must see" : "If time"}
                </button>
                <button type="button" className="icon" aria-label={`Remove ${place.name}`}
                  onClick={() => set({ stops: form.stops.filter((s) => s.id !== stop.id) })}>
                  <X size={16} />
                </button>
              </li>
            );
          })}
        </ul>
        <PlaceBox label="Search places" placeholder="Search any place, road or shop in Pune" near={form.start}
          idle={popular.slice(0, 6).map(toSuggestion)} shortcuts={SHORTCUTS} onPick={(p) => add(p.id, p)} />
        <div className="chips">
          {popular.slice(0, 6).map((p) => (
            <button type="button" key={p.id} onClick={() => add(p.id)}><Plus size={14} aria-hidden />{p.name}</button>
          ))}
        </div>
      </fieldset>

      <div className="row">
        <label className="field">Date
          <input type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </label>
        <label className="field">Leave at
          <input type="time" required value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
        </label>
        <label className="field">Finish by
          <input type="time" required value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
        </label>
      </div>

      <div className="start">
        <div className="field">
          <span aria-hidden>Starting from</span>
          <PlaceBox label="Starting from" placeholder="Area, society, road or landmark" near={form.start}
            value={form.start.label} idle={AREA_SUGGESTIONS}
            onPick={(p) => set({ start: { lat: p.lat, lon: p.lon, label: p.name.slice(0, 80) } })} />
        </div>
        <button type="button" className="ghost"
          onClick={() => locate().then((start) => { set({ start }); setNote(""); }, (e: Error) => setNote(e.message))}>
          <LocateFixed size={16} aria-hidden /> Use my location
        </button>
      </div>

      <Choice label="Travel by" value={form.mode} onChange={(mode) => set({ mode })}
        options={[["car", "Car"], ["bike", "Two-wheeler"], ["auto", "Auto"]]} />
      <Choice label="Pace" value={form.pace} onChange={(pace) => set({ pace })}
        options={[["relaxed", "Relaxed"], ["normal", "Normal"], ["packed", "Packed"]]} />

      <fieldset className="field">
        <legend>Food breaks</legend>
        <div className="chips">
          {MEALS.map((meal) => (
            <button type="button" key={meal} aria-pressed={form.meals.includes(meal)}
              onClick={() => set({ meals: form.meals.includes(meal) ? form.meals.filter((m) => m !== meal) : [...form.meals, meal] })}>
              {cap(meal)}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={form.veg} onChange={(e) => set({ veg: e.target.checked })} /> Vegetarian places only
        </label>
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={form.returnToStart} onChange={(e) => set({ returnToStart: e.target.checked })} />
        Return to the starting point
      </label>

      {(error || note) && <p className={error ? "error" : "muted"} role={error ? "alert" : "status"}>{error || note}</p>}

      <button type="submit" className="primary" disabled={busy || !form.stops.length}>
        {busy ? "Working out the best order…" : form.stops.length ? "Plan my day" : "Add a place to begin"}
      </button>
    </form>
  );
}
