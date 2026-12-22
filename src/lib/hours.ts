/** A small, strict subset of the OSM opening_hours syntax. Anything else is "unknown". */
export type Interval = [number, number];
export type Week = Interval[][];

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const TIME_RANGE = /^([01]?\d|2[0-4]):([0-5]\d)-([01]?\d|2[0-4]):([0-5]\d)$/;

function parseDays(spec: string): number[] | null {
  const days: number[] = [];
  for (const part of spec.split(",")) {
    const [from, to = from] = part.split("-");
    const a = DAYS.indexOf(from);
    const b = DAYS.indexOf(to);
    if (a < 0 || b < 0) return null;
    for (let d = a; ; d = (d + 1) % 7) {
      days.push(d);
      if (d === b) break;
    }
  }
  return days;
}

function parseTimes(spec: string): Interval[] | null {
  if (spec === "off" || spec === "closed") return [];
  const out: Interval[] = [];
  for (const part of spec.split(",")) {
    const m = TIME_RANGE.exec(part.trim());
    if (!m) return null;
    const start = Number(m[1]) * 60 + Number(m[2]);
    let end = Number(m[3]) * 60 + Number(m[4]);
    if (end <= start) end += 1440;
    out.push([start, end]);
  }
  return out;
}

export function parseHours(text: string): Week | null {
  if (text.trim() === "24/7") return DAYS.map(() => [[0, 1440]]);
  const week: Week = DAYS.map(() => []);
  const rules = text.split(";").map((r) => r.trim()).filter(Boolean);
  if (!rules.length) return null;
  for (const rule of rules) {
    const m = /^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su))*)\s+)?(.+)$/.exec(rule);
    if (!m) return null;
    const days = m[1] ? parseDays(m[1]) : [0, 1, 2, 3, 4, 5, 6];
    const times = parseTimes(m[2].replace(/,\s+/g, ","));
    if (!days || !times) return null;
    for (const d of days) week[d] = times;
  }
  return week;
}

/** First minute a visit of `duration` can begin at or after `arrive`, or null. */
export function earliestStart(windows: Interval[], arrive: number, duration: number): number | null {
  for (const [open, close] of windows) {
    const begin = Math.max(arrive, open);
    if (begin + duration <= close) return begin;
  }
  return null;
}

export function openStatus(hours: string | null, day: number, minute: number): "open" | "closed" | "unknown" {
  const week = hours ? parseHours(hours) : null;
  if (!week) return "unknown";
  return week[day].some(([o, c]) => minute >= o && minute < c) ? "open" : "closed";
}
