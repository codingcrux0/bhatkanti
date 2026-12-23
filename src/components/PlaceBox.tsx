"use client";
import { MapPin, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { km } from "@/lib/geo";
import type { LatLon, Suggestion } from "@/lib/types";
import { cardData } from "./HoverCard";

/** A search box with a dropdown of suggestions that fills as you type. */
export function PlaceBox({ label, placeholder, near, idle, shortcuts = [], value = "", onPick }: {
  label: string; placeholder: string; near: LatLon; idle: Suggestion[]; shortcuts?: string[];
  value?: string; onPick: (s: Suggestion) => void;
}) {
  const listId = useId();
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<{ q: string; list: Suggestion[]; failed: boolean }>({ q: "", list: [], failed: false });
  const q = (text ?? "").trim();
  const options = q.length < 2 ? idle : result.list;
  const current = q.length < 2 || result.q === q;

  useEffect(() => {
    if (q.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?${new URLSearchParams({ q, lat: String(near.lat), lon: String(near.lon) })}`, { signal: stop.signal });
        if (!res.ok) throw new Error();
        setResult({ q, list: await res.json(), failed: false });
      } catch {
        if (!stop.signal.aborted) setResult({ q, list: [], failed: true });
      }
    }, 150);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [q, near.lat, near.lon]);

  const pick = (s: Suggestion) => {
    onPick(s);
    setText(null);
    setOpen(false);
  };

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (options.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && current && options[active]) pick(options[active]);
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div className="box" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setText(null); } }}>
      <div className="search">
        <Search size={16} aria-hidden />
        <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          autoComplete="off" maxLength={80} placeholder={placeholder} value={text ?? value}
          onFocus={(e) => { setOpen(true); setActive(0); e.target.select(); }}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={onKeyDown} />
      </div>
      {open && (
        // Keeps focus on the input while the list is clicked.
        <div className="dropdown" onMouseDown={(e) => e.preventDefault()}>
          {shortcuts.length > 0 && q.length < 2 && (
            <div className="chips">
              {shortcuts.map((s) => (
                <button type="button" tabIndex={-1} key={s} onClick={() => { setText(s); setActive(0); }}>{s}</button>
              ))}
            </div>
          )}
          <ul id={listId} role="listbox" aria-label={label}>
            {options.map((s, i) => (
              <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} data-card={cardData(s)}
                onMouseEnter={() => setActive(i)} onClick={() => pick(s)}>
                <MapPin size={15} aria-hidden />
                <span><strong>{s.name}</strong><small>{[s.kind, s.area].filter(Boolean).join(" · ")}</small></span>
                <em>{km(near, s).toFixed(1)} km</em>
              </li>
            ))}
          </ul>
          {!options.length && (
            <p className="muted" role="status">
              {!current ? "Searching…" : result.failed ? "Search is not reachable. Check your connection." : "Nothing matches that search."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
