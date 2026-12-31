import { cityOf } from "./cities";
import { unit, type Vec } from "./earth";

/** The way midnight travels, with each city's hours ahead of London in winter. */
export const ROUTE = [
  { id: "auckland", hours: 13 }, { id: "sydney", hours: 11 }, { id: "tokyo", hours: 9 }, { id: "delhi", hours: 5.5 },
  { id: "dubai", hours: 4 }, { id: "london", hours: 0 }, { id: "new-york", hours: -5 }, { id: "san-francisco", hours: -8 },
];
export const POINTS: Vec[] = ROUTE.map((r) => unit(cityOf(r.id).lat, cityOf(r.id).lng));

const START = 0.09, END = 0.91;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Turns the scroll position into a place on the way. It rests a little at every city. */
export function whereOn(p: number) {
  const out = smooth(0.015, START, p) * (1 - smooth(END, 0.985, p)); // 0 at home, 1 on the way
  const k = Math.max(0, Math.min(1, (p - START) / (END - START))) * (ROUTE.length - 1);
  const leg = Math.min(ROUTE.length - 2, Math.floor(k));
  const at = leg + smooth(0.2, 0.8, k - leg);
  return { out, at, stop: out > 0.55 ? Math.round(at) : -1 };
}

/** A point on the shortest way between two places. */
export function between(p: Vec, q: Vec, k: number): Vec {
  const wide = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) || 0.001;
  const i = Math.sin((1 - k) * wide) / Math.sin(wide), j = Math.sin(k * wide) / Math.sin(wide);
  return [p[0] * i + q[0] * j, p[1] * i + q[1] * j, p[2] * i + q[2] * j];
}
