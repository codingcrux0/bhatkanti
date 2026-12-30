"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import photos from "@data/photos.json";
import { busiest } from "@/lib/busy";
import { closingLine, parseHours } from "@/lib/hours";
import { placeById } from "@/lib/places";
import { nowInPune, toClock, toMinutes, weekday } from "@/lib/time";

const DELAY = 700;

type Details = { id: string; name: string; area?: string; hours?: string | null };

/** Put the result in `data-card` to give any element a details box. */
export const cardData = ({ id, name, area, hours }: Details) => JSON.stringify({ id, name, area, hours });

const PHOTOS: Record<string, { by: string; licence: string }> = photos;

/** One small box for the whole screen, shown after resting on a place. */
export function HoverCard() {
  const [shown, setShown] = useState<{ place: Details; anchor: DOMRect } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let over: HTMLElement | null = null;
    // Where the pointer rests, so the box opens next to it even over a wide row.
    let pointer: DOMRect | null = null;
    const move = (e: Event) => {
      const { clientX, clientY, pointerType } = e as PointerEvent;
      pointer = pointerType === "mouse" ? new DOMRect(clientX - 12, clientY - 12, 24, 24) : null;
    };
    const hide = () => {
      clearTimeout(timer);
      over = null;
      setShown(null);
    };
    const show = (el: HTMLElement) => {
      if (el.isConnected) setShown({ place: JSON.parse(el.dataset.card!), anchor: pointer ?? el.getBoundingClientRect() });
    };
    const target = (e: Event) => (e.target as Element).closest?.<HTMLElement>("[data-card]") ?? null;
    const enter = (e: Event) => {
      const el = target(e);
      if (el === over) return;
      hide();
      if (!el) return;
      over = el;
      timer = setTimeout(show, DELAY, el);
    };
    // Scrolling moves places under a resting mouse without any new pointer event, so look again.
    const scrolled = () => {
      hide();
      const el = pointer && document.elementFromPoint(pointer.x + 12, pointer.y + 12)?.closest<HTMLElement>("[data-card]");
      if (!el) return;
      over = el;
      timer = setTimeout(show, DELAY, el);
    };
    // Map pins have no other job when tapped, so a tap opens the box at once.
    const tap = (e: Event) => {
      const el = target(e);
      if (!el?.classList.contains("pin")) return;
      clearTimeout(timer);
      over = el;
      show(el);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && hide();
    const events: [string, (e: Event) => void][] = [
      ["pointerover", enter], ["pointermove", move], ["focusin", (e) => { pointer = null; enter(e); }], ["pointerdown", hide], ["click", tap],
      ["scroll", scrolled], ["wheel", scrolled], ["keydown", key as (e: Event) => void],
    ];
    for (const [name, fn] of events) document.addEventListener(name, fn, true);
    return () => {
      clearTimeout(timer);
      for (const [name, fn] of events) document.removeEventListener(name, fn, true);
    };
  }, []);

  // Below the place, or above it when there is no room, and always on screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !shown) return;
    const { anchor } = shown;
    const below = anchor.bottom + 8;
    el.style.top = `${below + el.offsetHeight > innerHeight ? Math.max(8, anchor.top - el.offsetHeight - 8) : below}px`;
    el.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - el.offsetWidth - 8))}px`;
  }, [shown]);

  if (!shown) return null;
  const { id, name, area } = shown.place;
  const curated = placeById.get(id);
  const photo = PHOTOS[id];
  const now = nowInPune();
  const day = weekday(now.date);
  const hours = curated?.hours ?? shown.place.hours ?? null;
  const today = hours ? parseHours(hours)?.[day] : null;
  const allDay = hours?.trim() === "24/7";
  const crowded = curated && busiest(curated.category, hours, day);
  return (
    <div ref={box} className="card" role="tooltip">
      {photo && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized, and only loaded when shown */}
          <img src={`/photos/${id}.jpg`} alt="" width={240} height={92} />
          <figcaption>{photo.by} · {photo.licence}</figcaption>
        </figure>
      )}
      <strong>{name}</strong>
      <small>{[curated?.category, curated?.area ?? area].filter(Boolean).join(" · ")}</small>
      <p className="closing">{closingLine(hours, day, toMinutes(now.time))}</p>
      {today && today.length > 0 && !allDay && (
        <p>
          Today {today.map(([o, c]) => `${toClock(o)}–${toClock(c)}`).join(", ")}
          {curated && !curated.hoursVerified && <small> (usual hours)</small>}
        </p>
      )}
      {crowded && <p>Busiest {crowded}<small> (estimate)</small></p>}
      {curated ? (
        <p className="rating">
          <span role="img" aria-label={`${curated.popularity} of 5`}>{"★".repeat(curated.popularity)}<i>{"★".repeat(5 - curated.popularity)}</i></span>
          <small>Popularity (estimate)</small>
        </p>
      ) : <small>Not rated</small>}
    </div>
  );
}
