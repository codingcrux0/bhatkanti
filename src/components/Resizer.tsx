"use client";
import { useEffect, useRef } from "react";

const KEY = "bhatkanti.panel";

const width = (handle: HTMLElement) => handle.offsetLeft - handle.parentElement!.offsetLeft;
// Screen readers need the width of a focusable separator.
const report = (handle: HTMLElement) => handle.setAttribute("aria-valuenow", String(width(handle)));

/** The drag handle between the side panel and the map. */
export function Resizer() {
  const handle = useRef<HTMLDivElement>(null);

  // The width lives in a CSS variable, so dragging does not re-render the page.
  const apply = (width: number | null) => {
    const shell = handle.current!.parentElement!;
    if (width === null) shell.style.removeProperty("--panel");
    else shell.style.setProperty("--panel", `${Math.round(Math.min(720, Math.max(320, width)))}px`);
  };
  const current = () => width(handle.current!);
  const keep = () => {
    report(handle.current!);
    try {
      localStorage.setItem(KEY, String(current()));
    } catch {}
  };

  useEffect(() => {
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(KEY));
    } catch {}
    if (saved) apply(saved);
    report(handle.current!);
  }, []);

  return (
    <div ref={handle} className="resizer" role="separator" aria-orientation="vertical" aria-label="Resize the side panel"
      title="Drag to resize. Double-click to reset." tabIndex={0}
      aria-valuemin={320} aria-valuemax={720} aria-valuenow={400}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) apply(e.clientX - e.currentTarget.parentElement!.offsetLeft);
      }}
      onPointerUp={keep}
      onDoubleClick={() => { apply(null); keep(); }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        apply(current() + (e.key === "ArrowLeft" ? -24 : 24));
        keep();
      }} />
  );
}
