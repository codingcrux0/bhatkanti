"use client";
import Link from "next/link";
import { encodeRequest } from "@/lib/share";
import { useStored, write } from "@/lib/storage";
import { cardData } from "./HoverCard";

export function Saved() {
  const saved = useStored("saved");
  const history = useStored("history");
  return (
    <main className="page">
      <h1>Saved plans</h1>
      <p className="muted">Plans and history stay in this browser. Nothing is kept on a server.</p>
      {!saved.length && <p>You have no saved plans yet. <Link href="/">Plan a day</Link>.</p>}
      <ul className="cards">
        {saved.map((plan, i) => (
          <li key={JSON.stringify(plan.request)}>
            <span className="tag">{plan.request.date} · From {plan.request.start.label}</span>
            <h2>{plan.visits.filter((v) => v.kind === "place").map((v) => v.name).join(", ")}</h2>
            <ol className="compact">
              {plan.visits.map((v) => <li key={v.id} data-card={cardData(v)}><time>{v.begin}</time> {v.name}</li>)}
            </ol>
            <span className="actions">
              <a href={`/?p=${encodeRequest(plan.request)}`}>Plan again with current timings</a>
              <button type="button" onClick={() => write("saved", saved.filter((_, x) => x !== i))}>Delete</button>
            </span>
          </li>
        ))}
      </ul>
      {history.length > 0 && (
        <button type="button" className="ghost" onClick={() => write("history", [])}>Clear my history</button>
      )}
    </main>
  );
}
