"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { decodeRequest, encodeRequest } from "@/lib/share";
import { read, useHydrated, write } from "@/lib/storage";
import { nowInPune, toClock, toMinutes } from "@/lib/time";
import type { Plan, PlanRequest } from "@/lib/types";
import { Itinerary } from "./Itinerary";
import { PlanForm } from "./PlanForm";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map" /> });

export const AREAS = [
  { label: "Shivajinagar", lat: 18.5308, lon: 73.8475 },
  { label: "Pune Station", lat: 18.5286, lon: 73.8743 },
  { label: "Kothrud", lat: 18.5074, lon: 73.8077 },
  { label: "Viman Nagar", lat: 18.5679, lon: 73.9143 },
  { label: "Hadapsar", lat: 18.5089, lon: 73.9259 },
  { label: "Katraj", lat: 18.4575, lon: 73.8677 },
  { label: "Aundh", lat: 18.558, lon: 73.8075 },
  { label: "Hinjewadi", lat: 18.5913, lon: 73.7389 },
  { label: "Pimpri", lat: 18.6279, lon: 73.8009 },
  { label: "Chinchwad", lat: 18.6448, lon: 73.7998 },
  { label: "Nigdi", lat: 18.6517, lon: 73.7707 },
];

function defaultRequest(): PlanRequest {
  const now = nowInPune();
  const next = Math.ceil((toMinutes(now.time) + 15) / 30) * 30;
  // Late in the day, plan tomorrow instead.
  const tomorrow = next > 17 * 60;
  const date = tomorrow ? nowInPune(new Date(Date.now() + 86_400_000)).date : now.date;
  const startTime = toClock(tomorrow ? 9 * 60 : Math.max(next, 7 * 60));
  return {
    date, start: AREAS[0], startTime, endTime: "21:00",
    stops: read("picks").map((id) => ({ id, must: true })).slice(0, 10),
    mode: "car", pace: "normal", meals: ["lunch"], veg: false, returnToStart: false,
  };
}

export function Planner() {
  return useHydrated() ? <Workspace /> : <main className="shell"><p className="muted pad">Loading the planner…</p></main>;
}

function Workspace() {
  const [shared] = useState(() => decodeRequest(new URLSearchParams(location.search).get("p") ?? ""));
  const [request, setRequest] = useState<PlanRequest>(() => shared ?? defaultRequest());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(0);

  async function build(next: PlanRequest) {
    const id = ++latest.current;
    setRequest(next);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/plan", { method: "POST", body: JSON.stringify(next), signal: AbortSignal.timeout(20_000) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (id !== latest.current) return;
      setPlan(data);
      const ids = data.visits.filter((v: Plan["visits"][number]) => v.kind === "place").map((v: { id: string }) => v.id);
      write("history", [...ids, ...read("history")].slice(0, 60));
      write("picks", next.stops.map((s) => s.id));
      history.replaceState(null, "", `?p=${encodeRequest(next)}`);
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (id !== latest.current) return;
      setError(e instanceof Error && e.name === "Error" ? e.message : "Could not reach the planner. Check your connection and try again.");
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }

  // A shared link plans itself once.
  const opened = useRef(false);
  useEffect(() => {
    if (shared && !opened.current) {
      opened.current = true;
      void Promise.resolve().then(() => build(shared));
    }
  });

  return (
    <main className="shell">
      <section className="panel" aria-busy={busy}>
        {plan ? (
          <Itinerary key={plan.endTime + plan.visits.map((v) => v.id).join()} plan={plan} busy={busy} error={error}
            onEdit={() => { setPlan(null); setError(""); }} onReplan={build} />
        ) : (
          <PlanForm value={request} busy={busy} error={error} onSubmit={build} />
        )}
      </section>
      <MapView plan={plan} start={request.start} stopIds={request.stops.map((s) => s.id)} />
    </main>
  );
}
