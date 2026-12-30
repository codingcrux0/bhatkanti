/** When each kind of place tends to be crowded. Our own estimate: no live or measured crowd data. */
import { parseHours, type Interval } from "./hours";
import { toClock } from "./time";

// [weekdays, weekends]
const TYPICAL: Record<string, [Interval, Interval]> = {
  temple: [[1080, 1200], [540, 780]],
  heritage: [[960, 1080], [660, 1020]],
  museum: [[780, 960], [720, 1020]],
  park: [[1020, 1170], [1020, 1200]],
  nature: [[360, 480], [960, 1110]],
  viewpoint: [[1050, 1140], [1020, 1140]],
  fort: [[480, 660], [480, 780]],
  mall: [[1080, 1260], [960, 1260]],
  family: [[960, 1140], [660, 1140]],
};

/** The crowded stretch that falls inside opening hours, or null when there is nothing to say. */
export function busiest(category: string, hours: string | null, day: number) {
  const typical = TYPICAL[category]?.[day >= 5 ? 1 : 0];
  if (!typical) return null;
  const open: Interval[] = (hours ? parseHours(hours)?.[day] : null) ?? [[0, 1440]];
  const [from, to] = open
    .map(([o, c]): Interval => [Math.max(o, typical[0]), Math.min(c, typical[1])])
    .reduce((best, x) => (x[1] - x[0] > best[1] - best[0] ? x : best), [0, 0]);
  return to - from >= 30 ? `${toClock(from)}–${toClock(to)}` : null;
}
