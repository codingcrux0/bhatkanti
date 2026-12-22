"use client";
import { LngLatBounds, Map, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { placeById } from "@/lib/places";
import type { Guide } from "./Navigator";
import type { LatLon, Plan, Stop } from "@/lib/types";

setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export default function MapView({ plan, start, stops, guide }: { plan: Plan | null; start: LatLon; stops: Stop[]; guide: Guide | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // True once the user drags the map away from their own position.
  const [loose, setLoose] = useState(false);
  const key = JSON.stringify([start, stops.map((s) => s.spot ?? placeById.get(s.id)!)]);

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
      instance.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      instance.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#b4431c", "line-width": 4 }, layout: { "line-cap": "round", "line-join": "round" } });
      instance.addSource("guide", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      instance.addLayer({ id: "guide", type: "line", source: "guide", paint: { "line-color": "#1f5fbf", "line-width": 6 }, layout: { "line-cap": "round", "line-join": "round" } });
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
    const [from, chosen] = JSON.parse(key) as [LatLon, LatLon[]];
    const points: LatLon[] = plan ? plan.visits : chosen;
    const markers = [from, ...points].map((p, i) => {
      const el = document.createElement("span");
      el.className = i ? "pin" : "pin origin";
      el.textContent = i && plan ? String(i) : "";
      return new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(m);
    });
    (m.getSource("route") as GeoJSONSource).setData({
      type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: plan?.geometry ?? [] },
    });
    if (points.length) {
      const bounds = new LngLatBounds();
      for (const p of [from, ...points]) bounds.extend([p.lon, p.lat]);
      for (const c of plan?.geometry ?? []) bounds.extend(c);
      m.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 600 });
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [plan, key, ready]);

  const guiding = Boolean(guide);
  const line = guide?.line;
  const to = guide?.to;
  const lat = guide?.here?.lat;
  const lon = guide?.here?.lon;

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setPaintProperty("route", "line-opacity", line ? 0.2 : 1);
    (m.getSource("guide") as GeoJSONSource).setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line ?? [] } });
    if (!line || !to) return;
    const el = document.createElement("span");
    el.className = "pin goal";
    const marker = new Marker({ element: el }).setLngLat([to.lon, to.lat]).addTo(m);
    const bounds = new LngLatBounds();
    for (const c of line) bounds.extend(c);
    m.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 600 });
    return () => { marker.remove(); };
  }, [line, to, ready]);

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
      {lat !== undefined && loose && <button type="button" className="ghost recentre" onClick={() => setLoose(false)}>Re-centre</button>}
      {failed && <p className="muted pad">The map cannot be shown on this device. Your plan still works.</p>}
    </div>
  );
}
