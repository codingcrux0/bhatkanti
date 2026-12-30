"use client";
import { ArrowLeft, BedDouble, Bookmark, Check, Navigation, RefreshCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { km } from "@/lib/geo";
import { openStatus } from "@/lib/hours";
import { read, write } from "@/lib/storage";
import { nowInPune, toMinutes, weekday } from "@/lib/time";
import type { Leg, Plan, PlanRequest, Stay } from "@/lib/types";
import { cardData } from "./HoverCard";
import { Navigator, type Guide, type Target } from "./Navigator";
import { locate } from "./PlanForm";

const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

const TRAFFIC = { clear: "Clear roads", slow: "Slow traffic", heavy: "Heavy traffic" };
const traffic = ({ traffic: level }: Leg) => level && <> · <i className={`dot ${level}`} aria-hidden />{TRAFFIC[level]}</>;

function useNow() {
  const [now, setNow] = useState(() => nowInPune());
  useEffect(() => {
    const timer = setInterval(() => setNow(nowInPune()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function Itinerary({ plan, busy, error, onEdit, onReplan, onGuide }: {
  plan: Plan; busy: boolean; error: string; onEdit: () => void; onReplan: (r: PlanRequest) => void;
  onGuide: (g: Guide | null) => void;
}) {
  const now = useNow();
  const [done, setDone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [stays, setStays] = useState<(Stay & { km: number })[] | null>(null);
  const today = plan.request.date === now.date;
  const [going, setGoing] = useState<Target | null>(null);
  const pending = plan.visits.filter((v) => !done.includes(v.id));

  function go(target: Target | null) {
    setGoing(target);
    window.scrollTo({ top: 0 });
  }

  async function replan() {
    const stops = plan.request.stops.filter((s) => !done.includes(s.id));
    if (!stops.length) return setNote("Every place is marked done.");
    try {
      const start = await locate();
      const mealsLeft = plan.request.meals.filter((meal) => !plan.visits.some((v) => v.meal === meal && done.includes(v.id)));
      onReplan({ ...plan.request, start, date: now.date, startTime: now.time, stops, meals: mealsLeft });
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  function save() {
    const same = (p: Plan) => JSON.stringify(p.request) === JSON.stringify(plan.request);
    const ok = write("saved", [plan, ...read("saved").filter((p) => !same(p))].slice(0, 20));
    setNote(ok ? "Saved on this device. You can open it without a connection." : "This browser would not save the plan.");
  }

  async function share() {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: "My Pune day plan", url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Copy the address from your browser to share this plan.");
    }
  }

  async function findStays() {
    const last = plan.visits.at(-1) ?? plan.request.start;
    const all = (await import("@data/stays.json")).default as Stay[];
    setStays(all.map((s) => ({ ...s, km: km(last, s) })).sort((a, b) => a.km - b.km).slice(0, 5));
  }

  if (going) {
    const index = plan.visits.findIndex((v) => v.id === going.id);
    const following = index < 0 ? undefined : pending.find((v) => v.id !== going.id);
    return (
      <Navigator key={going.id} target={going} from={index > 0 ? { ...plan.visits[index - 1], label: plan.visits[index - 1].name } : plan.request.start}
        mode={plan.request.mode} nextName={following?.name ?? null} onGuide={onGuide} onExit={() => go(null)}
        onArrived={() => { setDone((d) => [...d, going.id]); go(following ?? null); }} />
    );
  }

  return (
    <div className="result">
      <button type="button" className="link" onClick={onEdit}><ArrowLeft size={16} aria-hidden /> Change the plan</button>
      <h1>{plan.visits.length ? `Your day ends at ${plan.endTime}` : "Nothing fits that time"}</h1>
      <p className="muted">
        {plan.totalKm} km · {duration(plan.travelMinutes)} {plan.request.mode === "transit" ? "travelling" : "on the road"} · {plan.request.mode === "transit" ? "Metro and bus timetables" : plan.trafficSource === "live" ? "Live traffic" : "Estimated traffic"}
        {plan.routingSource === "straight-line" && " · Road router offline, distances are rough"}
      </p>

      {plan.alerts.map((a) => <p key={a.text} className={`alert ${a.kind}`}>{a.text}</p>)}
      {plan.dropped.map((d) => <p key={d.id} className="alert dropped"><strong>{d.name} was left out.</strong> {d.reason}</p>)}

      {pending.length > 0 && (
        <button type="button" className="primary" onClick={() => go(pending[0])}>
          <Navigation size={16} aria-hidden /> Start directions
        </button>
      )}

      <ol className="timeline">
        <li className="origin"><time>{plan.request.startTime}</time><div><strong>{plan.request.start.label}</strong></div></li>
        {plan.visits.map((v, i) => {
          const status = today ? openStatus(v.hours, weekday(now.date), toMinutes(now.time)) : "unknown";
          return (
            <li key={v.id} className={done.includes(v.id) ? "done" : v.kind} style={{ animationDelay: `${i * 45}ms` }}>
              <time>{v.begin}</time>
              <div data-card={cardData(v)}>
                <p className="leg">{v.leg.minutes} min · {v.leg.km} km{v.waitMinutes > 4 && ` · ${v.waitMinutes} min wait`}{traffic(v.leg)}</p>
                {v.leg.ride && <p className="ride">{v.leg.ride}</p>}
                <strong tabIndex={0}>{v.kind === "meal" ? `${v.meal![0].toUpperCase()}${v.meal!.slice(1)} at ${v.name}` : v.name}</strong>
                <small>
                  {v.area} · until {v.leave}
                  {v.hours && ` · Hours ${v.hours.replaceAll(";", ",")}`}
                  {status !== "unknown" && <em className={status}> · {status === "open" ? "Open now" : "Closed now"}</em>}
                </small>
                <span className="actions">
                  <button type="button" onClick={() => go(v)}><Navigation size={14} aria-hidden /> Directions</button>
                  <button type="button" aria-pressed={done.includes(v.id)}
                    onClick={() => setDone((d) => (d.includes(v.id) ? d.filter((x) => x !== v.id) : [...d, v.id]))}>
                    <Check size={14} aria-hidden /> Done
                  </button>
                </span>
              </div>
            </li>
          );
        })}
        {plan.returnLeg && (
          <li className="origin">
            <time>{plan.endTime}</time>
            <div><p className="leg">{plan.returnLeg.minutes} min · {plan.returnLeg.km} km{traffic(plan.returnLeg)}</p>{plan.returnLeg.ride && <p className="ride">{plan.returnLeg.ride}</p>}<strong>Back at {plan.request.start.label}</strong></div>
          </li>
        )}
      </ol>

      {(error || note) && <p className={error ? "error" : "muted"} role={error ? "alert" : "status"}>{error || note}</p>}

      <div className="toolbar">
        <button type="button" className="primary" onClick={replan} disabled={busy}>
          <RefreshCw size={16} aria-hidden className={busy ? "spin" : ""} /> {busy ? "Re-planning…" : "Re-plan from here"}
        </button>
        <button type="button" className="ghost" onClick={save}><Bookmark size={16} aria-hidden /> Save</button>
        <button type="button" className="ghost" onClick={share}><Share2 size={16} aria-hidden /> Share</button>
        <button type="button" className="ghost" onClick={findStays}><BedDouble size={16} aria-hidden /> Stays nearby</button>
      </div>

      {stays && (
        <ul className="stays">
          {stays.map((s) => (
            <li key={s.id} data-card={cardData(s)}><strong>{s.name}</strong><small>{s.km.toFixed(1)} km from your last stop</small>
              <span className="actions"><button type="button" onClick={() => go(s)}><Navigation size={14} aria-hidden /> Directions</button></span></li>
          ))}
        </ul>
      )}
    </div>
  );
}
