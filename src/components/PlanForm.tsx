"use client";
import { LocateFixed, Plus, Search, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { inBounds } from "@/lib/geo";
import { parseRequest } from "@/lib/parse";
import { placeById, PLACES } from "@/lib/places";
import type { Meal, PlanRequest } from "@/lib/types";
import { AREAS } from "./Planner";

const MEALS: Meal[] = ["breakfast", "lunch", "snack", "dinner"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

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
  const [query, setQuery] = useState("");
  const [sentence, setSentence] = useState("");
  const [note, setNote] = useState("");
  const set = (patch: Partial<PlanRequest>) => setForm((f) => ({ ...f, ...patch }));
  const chosen = new Set(form.stops.map((s) => s.id));
  const q = query.trim().toLowerCase();
  const matches = PLACES.filter((p) => !chosen.has(p.id) && (!q || `${p.name} ${p.area} ${p.category}`.toLowerCase().includes(q)))
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, q ? 8 : 6);

  const add = (id: string) => {
    if (form.stops.length >= 10) return setNote("A day can hold at most 10 places.");
    set({ stops: [...form.stops, { id, must: true }] });
    setQuery("");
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
            const place = placeById.get(stop.id)!;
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
        <div className="search">
          <Search size={16} aria-hidden />
          <input aria-label="Search places" placeholder="Search forts, temples, parks, malls" value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (q && matches[0]) add(matches[0].id); } }} />
        </div>
        <div className="chips">
          {matches.map((p) => (
            <button type="button" key={p.id} onClick={() => add(p.id)}><Plus size={14} aria-hidden />{p.name}</button>
          ))}
          {!matches.length && <p className="muted">No place matches that search.</p>}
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
        <label className="field">Starting from
          <select value={form.start.label} onChange={(e) => set({ start: AREAS.find((a) => a.label === e.target.value)! })}>
            {!AREAS.some((a) => a.label === form.start.label) && <option>{form.start.label}</option>}
            {AREAS.map((a) => <option key={a.label}>{a.label}</option>)}
          </select>
        </label>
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
