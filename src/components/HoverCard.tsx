"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { closingLine } from "@/lib/hours";
import { placeById } from "@/lib/places";
import { nowInPune, toMinutes, weekday } from "@/lib/time";

const DELAY = 2000;

type Details = { id: string; name: string; area?: string; hours?: string | null };

/** Put the result in `data-card` to give any element a details box. */
export const cardData = ({ id, name, area, hours }: Details) => JSON.stringify({ id, name, area, hours });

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
      const { clientX, clientY } = e as PointerEvent;
      pointer = new DOMRect(clientX - 12, clientY - 12, 24, 24);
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
      ["scroll", hide], ["wheel", hide], ["keydown", key as (e: Event) => void],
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
  const curated = placeById.get(shown.place.id);
  const now = nowInPune();
  const hours = curated?.hours ?? shown.place.hours ?? null;
  return (
    <div ref={box} className="card" role="tooltip">
      <strong>{shown.place.name}</strong>
      <small>{[curated?.category, curated?.area ?? shown.place.area].filter(Boolean).join(" · ")}</small>
      {curated && <p>{curated.note}</p>}
      <p className="closing">
        {closingLine(hours, weekday(now.date), toMinutes(now.time))}
        {hours && curated && !curated.hoursVerified && <small> (usual hours)</small>}
      </p>
      {curated ? (
        <p className="rating">
          <span aria-hidden>{"★".repeat(curated.popularity)}<i>{"★".repeat(5 - curated.popularity)}</i></span>
          <small>Popularity {curated.popularity} of 5, our estimate</small>
        </p>
      ) : <small>Not rated</small>}
    </div>
  );
}
