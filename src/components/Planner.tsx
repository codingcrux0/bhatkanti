"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { AREAS, placeById } from "@/lib/places";
import { decodeRequest, encodeRequest } from "@/lib/share";
import { read, useHydrated, write } from "@/lib/storage";
import { nowInPune, toClock, toMinutes } from "@/lib/time";
import type { Plan, PlanRequest } from "@/lib/types";
import { Itinerary } from "./Itinerary";
import { HoverCard } from "./HoverCard";
import type { Guide } from "./Navigator";
import { Resizer } from "./Resizer";
import { locate, PlanForm } from "./PlanForm";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map" /> });

function defaultRequest(): PlanRequest {
  const now = nowInPune();
  const next = Math.ceil((toMinutes(now.time) + 15) / 30) * 30;
  // Late in the day, plan tomorrow instead.
  const tomorrow = next > 17 * 60;
  const date = tomorrow ? nowInPune(new Date(Date.now() + 86_400_000)).date : now.date;
  const startTime = toClock(tomorrow ? 9 * 60 : Math.max(next, 7 * 60));
  return {
    date, start: { ...AREAS[0], label: "" }, startTime, endTime: "21:00",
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
  const [guide, setGuide] = useState<Guide | null>(null);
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
      write("history", [...ids.filter((v: string) => placeById.has(v)), ...read("history")].slice(0, 60));
      write("picks", next.stops.filter((s) => !s.spot).map((s) => s.id));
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
      // Without a start, the link means "from where you are". The form says why if that fails.
      void Promise.resolve().then(async () => {
        if (shared.start.label) return build(shared);
        const start = await locate().catch(() => null);
        if (start) await build({ ...shared, start });
      });
    }
  });

  return (
    <main className={guide ? "shell guiding" : "shell"}>
      <section className="panel" aria-busy={busy}>
        {plan ? (
          <Itinerary key={plan.endTime + plan.visits.map((v) => v.id).join()} plan={plan} busy={busy} error={error}
            onEdit={() => { setPlan(null); setError(""); }} onReplan={build} onGuide={setGuide} />
        ) : (
          <PlanForm value={request} busy={busy} error={error} onSubmit={build} />
        )}
      </section>
      <Resizer />
      <MapView plan={plan} start={request.start} stops={request.stops} guide={guide} />
      <HoverCard />
    </main>
  );
}
