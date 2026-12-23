"use client";
import { ArrowUp, Bus, CornerUpLeft, CornerUpRight, Footprints, MapPin, RotateCw, TrainFront, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inBounds, km } from "@/lib/geo";
import { distance, progress, type Route } from "@/lib/nav";
import { nowInPune, toClock, toMinutes } from "@/lib/time";
import type { LatLon, Mode } from "@/lib/types";
import { cardData } from "./HoverCard";

export type Target = LatLon & { id: string; name: string; area?: string; hours?: string | null };
export type Guide = { line: [number, number][]; walks?: [number, number][][]; here: LatLon | null; to: Target };

// Buses and trains are followed loosely, as their tracks are coarser and a new route mid-ride is no help.
const OFF_ROUTE_METRES = { road: 50, transit: 300 };
const BY_ICON = { walk: Footprints, bus: Bus, metro: TrainFront };
const unsupported = "This device cannot share its location.";

/** Live guidance to one stop. Follows the device and finds a new route when it strays. */
export function Navigator({ target, from, mode, nextName, onGuide, onArrived, onExit }: {
  target: Target; from: LatLon & { label: string }; mode: Mode; nextName: string | null;
  onGuide: (g: Guide | null) => void; onArrived: () => void; onExit: () => void;
}) {
  // The parent rebuilds this object on each render; the first one is the one that counts.
  const [previous] = useState(from);
  const [travel, setTravel] = useState<Mode>(mode);
  const [here, setHere] = useState<(LatLon & { accuracy: number }) | null>(null);
  const [lost, setLost] = useState(() => (typeof navigator !== "undefined" && !navigator.geolocation ? unsupported : ""));
  const [origin, setOrigin] = useState<LatLon | null>(() => (lost ? previous : null));
  const [route, setRoute] = useState<Route | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(false);
  const line = useRef<[number, number][]>([]);
  const strays = useRef(0);
  const routedAt = useRef(0);
  const said = useRef("");
  const tolerance = useRef(OFF_ROUTE_METRES.road);

  useEffect(() => {
    if (!navigator.geolocation) return;
    // Without a position there is still a route to show, from the previous stop.
    const fallBack = (why: string) => { setLost(why); setHere(null); setOrigin((o) => o ?? previous); };
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const at = { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy };
        if (!inBounds(at)) return fallBack("You are outside Pune and PCMC.");
        setLost("");
        setHere(at);
        const off = line.current.length > 1 && at.accuracy < 100 && progress(line.current, at).off > Math.max(tolerance.current, at.accuracy);
        strays.current = off ? strays.current + 1 : 0;
        // Two stray fixes in a row, so one bad reading does not redraw the route.
        const again = strays.current >= 2 && Date.now() - routedAt.current > 8000;
        setOrigin((o) => (!o || again || o === previous ? at : o));
      },
      () => fallBack("Your location is not shared."),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 2000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [previous]);

  useEffect(() => {
    if (!origin) return;
    const stop = new AbortController();
    routedAt.current = Date.now();
    tolerance.current = OFF_ROUTE_METRES[travel === "transit" ? "transit" : "road"];
    fetch("/api/route", {
      method: "POST", signal: stop.signal,
      body: JSON.stringify({ from: { lat: origin.lat, lon: origin.lon }, to: { lat: target.lat, lon: target.lon }, mode: travel }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        line.current = data.line;
        strays.current = 0;
        setRoute(data);
        setFailed("");
      })
      .catch((e) => {
        if (!stop.signal.aborted) setFailed(e.name === "Error" ? e.message : "Could not get directions. Check your connection.");
      });
    return () => stop.abort();
  }, [origin, attempt, target.lat, target.lon, travel]);

  // The screen must not sleep while someone is following it.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let ended = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock?.request("screen");
        if (ended) void lock?.release();
      } catch {
        // Refused, for example on low battery. Guidance still works.
      }
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    onGuide(route ? { line: route.line, walks: route.walks, here, to: target } : null);
  }, [route, here, target, onGuide]);
  useEffect(() => () => onGuide(null), [onGuide]);

  function switchTo(next: Mode) {
    if (next === travel) return;
    line.current = [];
    said.current = "";
    setRoute(null);
    setFailed("");
    setTravel(next);
  }

  const at = route && here ? progress(route.line, here) : null;
  const scale = route && at ? at.total / (route.meters || 1) : 1;
  const next = route && (at ? route.steps.find((s) => s.along * scale > at.along + 15) ?? route.steps.at(-1)! : route.steps[0]);
  const toTurn = next && at ? Math.max(0, next.along * scale - at.along) : null;
  const arrived = Boolean(here && at && (at.left < 30 || km(here, target) < 0.04));
  const left = route ? (at ? at.left * (route.meters / (at.total || 1)) : route.meters) : 0;
  const minutes = route ? Math.max(1, Math.round(route.minutes * (left / (route.meters || 1)))) : 0;

  // Announce each turn once from a distance and once close to it.
  const near = toTurn !== null && toTurn < 60;
  const phrase = arrived ? `You have arrived at ${target.name}` : next && toTurn !== null ? (near ? next.text : `In ${distance(toTurn)}, ${next.text}`) : "";
  const key = arrived ? "arrived" : next ? `${next.text}|${next.along}|${near}` : "";
  useEffect(() => {
    if (muted || !phrase || said.current === key || !window.speechSynthesis) return;
    said.current = key;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(phrase));
  }, [key, phrase, muted]);

  const words = next ? next.text.split(" onto ")[0] : "";
  const Arrow = arrived ? MapPin : next && next.by ? BY_ICON[next.by] : /roundabout|U-turn/.test(words) ? RotateCw : /left/.test(words) ? CornerUpLeft : /right/.test(words) ? CornerUpRight : ArrowUp;

  return (
    <div className="result">
      <div className="turn" role="status">
        <Arrow size={26} aria-hidden />
        <div>
          {arrived ? <strong>You have arrived</strong> : next ? (
            <>
              {toTurn !== null && <small>In {distance(toTurn)}</small>}
              <strong>{next.text}</strong>
            </>
          ) : <strong>{failed ? "No directions yet" : origin ? "Finding the route…" : "Finding your location…"}</strong>}
        </div>
      </div>

      <div>
        <h1 data-card={cardData(target)}>{target.name}</h1>
        {route && !arrived && (
          <p className="muted">{distance(left)} · about {minutes} min · there by {route.arrive ?? toClock(toMinutes(nowInPune().time) + minutes)}</p>
        )}
      </div>

      <div className="segmented" role="group" aria-label="Get there by">
        <button type="button" aria-pressed={travel !== "transit"} onClick={() => switchTo(mode === "transit" ? "auto" : mode)}>
          {mode === "bike" ? "Two-wheeler" : mode === "car" ? "Car" : "Auto"}
        </button>
        <button type="button" aria-pressed={travel === "transit"} onClick={() => switchTo("transit")}>Metro &amp; bus</button>
      </div>

      {lost && <p className="alert info">{lost} Showing the route from {previous.label}. Live guidance needs your location.</p>}
      {here && here.accuracy >= 100 && <p className="alert info">Your location is only accurate to about {distance(here.accuracy)}.</p>}
      {failed && (
        <p className="alert dropped" role="alert">
          {failed} <button type="button" className="toggle" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </p>
      )}

      <div className="toolbar">
        {nextName && <button type="button" className="primary" onClick={onArrived}>Done, go to {nextName}</button>}
        <button type="button" className="ghost" aria-pressed={!muted} onClick={() => { window.speechSynthesis?.cancel(); setMuted((m) => !m); }}>
          {muted ? <VolumeX size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />} {muted ? "Voice off" : "Voice on"}
        </button>
        <button type="button" className="ghost" onClick={onExit}><X size={16} aria-hidden /> End directions</button>
      </div>

      {route && (
        <details className="options">
          <summary>All steps<small>{route.steps.length} steps</small></summary>
          <ol className="steps">
            {route.steps.map((s, i) => <li key={i}>{s.text}{i > 0 && <small>after {distance(s.along)}</small>}</li>)}
          </ol>
        </details>
      )}
    </div>
  );
}
