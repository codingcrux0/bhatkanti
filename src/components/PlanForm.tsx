"use client";
import { GripVertical, LocateFixed, X } from "lucide-react";
import { useEffect, useState } from "react";
import { inBounds } from "@/lib/geo";
import { placeById, PLACES } from "@/lib/places";
import { MY_LOCATION } from "@/lib/share";
import { nowInPune, toClock, toMinutes } from "@/lib/time";
import type { Meal, PlanRequest, Suggestion } from "@/lib/types";
import { cardData } from "./HoverCard";
import { PlaceBox } from "./PlaceBox";

const MEALS: Meal[] = ["breakfast", "lunch", "snack", "dinner"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const POPULAR = [...PLACES].sort((a, b) => b.popularity - a.popularity);
const toSuggestion = (p: (typeof PLACES)[number]) => ({ ...p, kind: p.category });
const SHORTCUTS = ["Restaurant", "Cafe", "College", "Mall", "Hospital", "ATM", "Petrol pump", "Station"];
const MODES: [PlanRequest["mode"], string][] = [["car", "Car"], ["bike", "Two-wheeler"], ["auto", "Auto"], ["transit", "Metro & bus"]];
const PACES: [PlanRequest["pace"], string][] = [["relaxed", "Relaxed"], ["normal", "Normal"], ["packed", "Packed"]];

export function locate(): Promise<PlanRequest["start"]> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This device cannot share its location."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lon: coords.longitude, label: MY_LOCATION };
        if (inBounds(point)) resolve(point);
        else reject(new Error("You seem to be outside Pune and PCMC. Choose where you start."));
      },
      () => reject(new Error("Location was not shared. Choose where you start.")),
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
  const [note, setNote] = useState("");
  const set = (patch: Partial<PlanRequest>) => setForm((f) => ({ ...f, ...patch }));
  const [locating, setLocating] = useState(!value.start.label);
  const [changing, setChanging] = useState(false);
  const [unlocated, setUnlocated] = useState("");

  // The day starts where the person is, unless they have already said otherwise.
  useEffect(() => {
    if (value.start.label) return;
    locate()
      .then((start) => setForm((f) => (f.start.label ? f : { ...f, start })), (e: Error) => setUnlocated(e.message))
      .finally(() => setLocating(false));
  }, [value.start.label]);
  const atMyLocation = form.start.label === MY_LOCATION && !changing;
  // Says why no start was filled in, and goes once there is one.
  const hint = note || (form.start.label ? "" : unlocated);
  const chosen = new Set(form.stops.map((s) => s.id));
  const popular = POPULAR.filter((p) => !chosen.has(p.id));

  const add = (id: string, spot?: Suggestion) => {
    if (chosen.has(id)) return setNote("That place is already in your day.");
    if (form.stops.length >= 10) return setNote("A day can hold at most 10 places.");
    const extra = spot && !placeById.has(id) ? { spot: { name: spot.name, area: spot.area, lat: spot.lat, lon: spot.lon } } : {};
    set({ stops: [...form.stops, { id, must: true, ...extra }] });
    setNote("");
  };

  // Moves one chosen place to another position in the list.
  const move = (id: string, to: number) => setForm((f) => {
    const from = f.stops.findIndex((s) => s.id === id);
    if (from < 0 || to < 0 || to >= f.stops.length || from === to) return f;
    const stops = [...f.stops];
    stops.splice(to, 0, ...stops.splice(from, 1));
    return { ...f, stops };
  });

  // Listens on the window, because reordering moves the row that was grabbed.
  function drag(e: React.PointerEvent<HTMLElement>, id: string) {
    e.preventDefault();
    const list = e.currentTarget.closest("ul")!;
    const over = (event: PointerEvent) => {
      const to = [...list.children].findIndex((row) => event.clientY < row.getBoundingClientRect().bottom);
      move(id, to < 0 ? list.children.length - 1 : to);
    };
    const stop = () => {
      removeEventListener("pointermove", over);
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
    };
    addEventListener("pointermove", over);
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
  }

  // Leaving now also means today, and an end time that is still ahead.
  const leaveNow = () => {
    const { date, time } = nowInPune();
    const later = toClock(Math.min(toMinutes(time) + 240, 23 * 60 + 59));
    set({ date, startTime: time, endTime: form.endTime > time ? form.endTime : later });
  };

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <h1>Plan your day in Pune</h1>

      {atMyLocation ? (
        <p className="here">
          <LocateFixed size={16} aria-hidden /> Starting from your location
          <button type="button" className="toggle" onClick={() => setChanging(true)}>Change</button>
        </p>
      ) : (
        <div className="field">
          <span aria-hidden>Starting from</span>
          <div className="start">
            <PlaceBox label="Starting from" placeholder={locating ? "Finding your location…" : "Search colleges, landmarks, shops"} near={form.start}
              value={form.start.label} idle={POPULAR.slice(0, 6).map(toSuggestion)} shortcuts={SHORTCUTS}
              onPick={(p) => { set({ start: { lat: p.lat, lon: p.lon, label: p.name.slice(0, 80) } }); setNote(""); }} />
            <button type="button" className="ghost square" aria-label="Use my location" title="Use my location"
              onClick={() => locate().then((start) => { set({ start }); setChanging(false); setNote(""); }, (e: Error) => setNote(e.message))}>
              <LocateFixed size={18} aria-hidden />
            </button>
          </div>
        </div>
      )}

      <fieldset className="field">
        <legend>Places to visit</legend>
        <ul className="chosen">
          {form.stops.map((stop, index) => {
            const place = placeById.get(stop.id) ?? stop.spot!;
            return (
              <li key={stop.id}>
                {form.stops.length > 1 && (
                  <button type="button" className="grip" aria-label={`Move ${place.name}`} title="Drag, or use the arrow keys"
                    onPointerDown={(e) => drag(e, stop.id)}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                      e.preventDefault();
                      move(stop.id, index + (e.key === "ArrowUp" ? -1 : 1));
                    }}>
                    <GripVertical size={16} aria-hidden />
                  </button>
                )}
                <span data-card={cardData({ id: stop.id, name: place.name, area: place.area })}><strong>{place.name}</strong><small>{place.area}</small></span>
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
        {form.stops.length > 1 && (
          <label className="check">
            <input type="checkbox" checked={!!form.keepOrder} onChange={(e) => set({ keepOrder: e.target.checked })} />
            Visit in this order
          </label>
        )}
        <PlaceBox label="Search places" placeholder="Search colleges, landmarks, shops" near={form.start}
          idle={popular.slice(0, 6).map(toSuggestion)} shortcuts={SHORTCUTS} onPick={(p) => add(p.id, p)} />
      </fieldset>

      <div className="row">
        <label className="field">Date
          <input type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </label>
        <div className="field">
          <span className="labelled">
            <label htmlFor="leave-at">Leave at</label>
            <button type="button" onClick={leaveNow}>Now</button>
          </span>
          <input id="leave-at" type="time" required value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
        </div>
        <label className="field">Finish by
          <input type="time" required value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
        </label>
      </div>

      <details className="options">
        <summary>
          <span>Trip options</span>
          <small>
            {[MODES.find(([k]) => k === form.mode)![1], PACES.find(([k]) => k === form.pace)![1], ...MEALS.filter((m) => form.meals.includes(m)).map(cap)].join(" · ")}
          </small>
        </summary>
        <Choice label="Travel by" value={form.mode} onChange={(mode) => set({ mode })} options={MODES} />
        <Choice label="Pace" value={form.pace} onChange={(pace) => set({ pace })} options={PACES} />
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
      </details>

      <div className="submit">
        {(error || hint) && <p className={error ? "error" : "muted"} role={error ? "alert" : "status"}>{error || hint}</p>}
        <button type="submit" className="primary" disabled={busy || !form.stops.length || !form.start.label}>
          {busy ? "Working out the best order…" : !form.stops.length ? "Add a place to begin" : form.start.label ? "Plan my day" : "Choose where you start"}
        </button>
      </div>
    </form>
  );
}
