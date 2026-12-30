"use client";
import { LngLatBounds, Map, Marker, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { placeById } from "@/lib/places";
import metro from "@data/metro.json";
import { cardData } from "./HoverCard";
import type { Guide } from "./Navigator";
import type { LatLon, Plan, Stop } from "@/lib/types";

setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

type Pin = LatLon & { id: string; name: string; area: string; hours?: string | null };
const METRO_LAYERS = ["metro-line", "metro-station", "metro-name"];
// Map paint cannot read CSS variables: keep these in step with globals.css.
const TRAFFIC = { clear: "#2e8b47", slow: "#e59a00", heavy: "#cc1f1f" };
const ACCENT = "#b4431c";
const byZoom = (near: number, far: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 10, near, 16, far];
// Offset is to the right of travel, so the way out and the way back sit side by side.
const OFFSET = byZoom(2, 4);
const legsOf = (plan: Plan) => [...plan.visits.map((v) => v.leg), ...(plan.returnLeg ? [plan.returnLeg] : [])];

/** One feature per leg, coloured by its traffic. Plans saved before legLines draw as one line. */
function routeLines(plan: Plan | null) {
  const legs = plan?.legLines ? legsOf(plan) : [];
  const data = lines(plan ? (plan.legLines ?? [plan.geometry]) : []);
  return { ...data, features: data.features.map((f, i) => ({ ...f, properties: { colour: legs[i]?.traffic ? TRAFFIC[legs[i].traffic] : ACCENT } })) };
}

/** Shifts pins sideways where they would hide one another at this zoom. */
function spread(m: Map, markers: Marker[]) {
  const placed: { x: number; y: number }[] = [];
  for (const marker of markers) {
    const { x, y } = m.project(marker.getLngLat());
    let dx = 0;
    while (placed.some((p) => Math.hypot(p.x - x - dx, p.y - y) < 16)) dx += 18;
    placed.push({ x: x + dx, y });
    marker.setOffset([dx, 0]);
  }
}
const lines = (parts: number[][][]) => ({
  type: "FeatureCollection" as const,
  features: parts.map((coordinates) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates } })),
});

/** Short dashes from each pin to the nearest point of the route, for places set back from the road. */
function connectors(points: LatLon[], route: [number, number][]) {
  return lines(route.length ? points.map((p) => {
    const flat = Math.cos((p.lat * Math.PI) / 180);
    const gap = ([lon, lat]: [number, number]) => ((lon - p.lon) * flat) ** 2 + (lat - p.lat) ** 2;
    return [[p.lon, p.lat], route.reduce((best, c) => (gap(c) < gap(best) ? c : best))];
  }) : []);
}

export default function MapView({ plan, start, stops, guide }: { plan: Plan | null; start: LatLon & { label: string }; stops: Stop[]; guide: Guide | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // True once the user drags the map away from their own position.
  const [loose, setLoose] = useState(false);
  // Null until the button is used: metro shows only for metro and bus plans.
  const [chosenRail, setRail] = useState<boolean | null>(null);
  const rail = chosenRail ?? plan?.request.mode === "transit";
  const from = plan ? plan.request.start : start;
  // No origin pin until there is a known start.
  const key = JSON.stringify([from.label ? from : null, stops.map((s) => ({ id: s.id, ...(s.spot ?? placeById.get(s.id)!) }))]);

  useEffect(() => {
    let instance: Map;
    try {
      instance = new Map({
        container: box.current!,
        style: "https://tiles.openfreemap.org/styles/positron",
        center: [73.84, 18.54],
        zoom: 10.5,
        attributionControl: { compact: true },
      });
    } catch {
      // No WebGL: the plan still works without a map.
      void Promise.resolve().then(() => setFailed(true));
      return;
    }
    instance.on("load", () => {
      instance.addSource("metro", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            ...metro.lines.map((l) => ({ type: "Feature" as const, properties: { colour: l.name.startsWith("Aqua") ? "#0f8f9c" : "#7a4bb0" }, geometry: { type: "LineString" as const, coordinates: l.line } })),
            ...metro.stations.map((s) => ({ type: "Feature" as const, properties: { name: s.name }, geometry: { type: "Point" as const, coordinates: s.at } })),
          ],
        },
      });
      instance.addLayer({ id: "metro-line", type: "line", source: "metro", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": ["get", "colour"], "line-width": 2.5, "line-opacity": 0.55 } });
      instance.addLayer({ id: "metro-station", type: "circle", source: "metro", filter: ["==", ["geometry-type"], "Point"], minzoom: 11, paint: { "circle-radius": 2.5, "circle-color": "#fff", "circle-stroke-width": 1, "circle-stroke-color": "#8a8a8a" } });
      instance.addLayer({ id: "metro-name", type: "symbol", source: "metro", filter: ["==", ["geometry-type"], "Point"], minzoom: 13, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1], "text-anchor": "top" }, paint: { "text-color": "#333", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      instance.addSource("connectors", { type: "geojson", data: lines([]) });
      instance.addLayer({ id: "connectors", type: "line", source: "connectors", paint: { "line-color": ACCENT, "line-width": 2, "line-dasharray": [1, 1.5] } });
      instance.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      instance.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": "#fff", "line-width": byZoom(6, 10), "line-offset": OFFSET }, layout: { "line-cap": "round", "line-join": "round" } });
      instance.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": ["get", "colour"], "line-width": byZoom(3, 6), "line-offset": OFFSET }, layout: { "line-cap": "round", "line-join": "round" } });
      instance.addSource("guide", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      instance.addLayer({ id: "guide", type: "line", source: "guide", paint: { "line-color": "#1f5fbf", "line-width": 6 }, layout: { "line-cap": "round", "line-join": "round" } });
      instance.addSource("walks", { type: "geojson", data: lines([]) });
      // White dots over the guide line mark the parts done on foot.
      instance.addLayer({ id: "walks", type: "line", source: "walks", paint: { "line-color": "#fff", "line-width": 3, "line-dasharray": [0.1, 2] }, layout: { "line-cap": "round" } });
      setReady(true);
    });
    instance.on("dragstart", () => setLoose(true));
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const [origin, chosen] = JSON.parse(key) as [LatLon | null, Pin[]];
    const points: Pin[] = plan ? plan.visits : chosen;
    const all: LatLon[] = origin ? [origin, ...points] : points;
    const markers = all.map((p, i) => {
      const number = origin ? i : i + 1;
      const el = document.createElement("span");
      el.className = number ? "pin" : "pin origin";
      el.textContent = number && plan ? String(number) : "";
      if (number) {
        el.dataset.card = cardData(points[number - 1]);
        el.tabIndex = 0;
      }
      return new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(m);
    });
    (m.getSource("route") as GeoJSONSource).setData(routeLines(plan));
    (m.getSource("connectors") as GeoJSONSource).setData(connectors(all, plan?.geometry ?? []));
    if (points.length) {
      const bounds = new LngLatBounds();
      for (const p of all) bounds.extend([p.lon, p.lat]);
      for (const c of plan?.geometry ?? []) bounds.extend(c);
      // Leaves room for the legend, which sits at the top on phones and the bottom otherwise.
      const phone = m.getContainer().clientWidth < 600;
      m.fitBounds(bounds, { padding: { left: 32, right: 32, top: phone ? 72 : 48, bottom: phone ? 56 : 84 }, maxZoom: 14, duration: 600 });
    }
    const unstack = () => spread(m, markers);
    unstack();
    m.on("zoom", unstack);
    return () => {
      m.off("zoom", unstack);
      markers.forEach((marker) => marker.remove());
    };
  }, [plan, key, ready]);

  const guiding = Boolean(guide);
  const line = guide?.line;
  // While guiding, the dots mark the walking in the directions, not in the plan.
  const walks = guide ? guide.walks : plan?.walks;
  const to = guide?.to;
  const lat = guide?.here?.lat;
  const lon = guide?.here?.lon;

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setPaintProperty("route", "line-opacity", line ? 0.2 : 1);
    m.setPaintProperty("route-casing", "line-opacity", line ? 0.2 : 1);
    m.setPaintProperty("connectors", "line-opacity", line ? 0.2 : 1);
    (m.getSource("guide") as GeoJSONSource).setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line ?? [] } });
    if (!line || !to) return;
    const el = document.createElement("span");
    el.className = "pin goal";
    el.dataset.card = cardData(to);
    const marker = new Marker({ element: el }).setLngLat([to.lon, to.lat]).addTo(m);
    const bounds = new LngLatBounds();
    for (const c of line) bounds.extend(c);
    m.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 600 });
    return () => { marker.remove(); };
  }, [line, to, ready]);

  useEffect(() => {
    if (ready) (map.current?.getSource("walks") as GeoJSONSource | undefined)?.setData(lines(walks ?? []));
  }, [walks, ready]);

  useEffect(() => {
    if (!ready) return;
    for (const id of METRO_LAYERS) map.current?.setLayoutProperty(id, "visibility", rail ? "visible" : "none");
  }, [rail, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || lat === undefined || lon === undefined) return;
    const el = document.createElement("span");
    el.className = "me";
    el.title = "Your location";
    const marker = new Marker({ element: el }).setLngLat([lon, lat]).addTo(m);
    if (!loose) m.easeTo({ center: [lon, lat], zoom: Math.max(m.getZoom(), 16), duration: 600 });
    return () => { marker.remove(); };
  }, [lat, lon, line, loose, ready]);

  // Each new set of directions starts by following again.
  if (!guiding && loose) setLoose(false);

  return (
    <div className="map">
      <div ref={box} className="map-canvas" role="region" aria-label="Map of your route" />
      {ready && <button type="button" className="ghost rail" aria-pressed={rail} onClick={() => setRail(!rail)}>Metro lines</button>}
      {ready && !guiding && plan && legsOf(plan).some((l) => l.traffic) && (
        <div className="legend">
          <strong>{plan.trafficSource === "live" ? "Live traffic" : "Estimated traffic"}</strong>
          <span><i className="dot clear" />Clear</span>
          <span><i className="dot slow" />Slow</span>
          <span><i className="dot heavy" />Heavy</span>
        </div>
      )}
      {lat !== undefined && loose && <button type="button" className="ghost recentre" onClick={() => setLoose(false)}>Re-centre</button>}
      {failed && <p className="muted pad">The map cannot be shown on this device. Your plan still works.</p>}
    </div>
  );
}
