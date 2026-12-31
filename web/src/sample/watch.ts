/* The watch in the sample version. Breaking and repairing the practice site plays back what the real
   watcher did in a test run, with its times moved to now. Each film is a list of [milliseconds, answer]. */
import type { Watching } from "../watch";
import recorded from "./watch.json";

const films = recorded as unknown as Record<string, [number, Watching][]>;
let film = "calm", began = Date.now();

function frame(): Watching {
  const passed = Date.now() - began, frames = films[film];
  const [at, seen] = frames.filter(([ms]) => ms <= passed).pop() ?? frames[0];
  const shift = Date.now() - Date.parse(seen.now) - Math.min(passed - at, 1e9);
  const now = JSON.parse(JSON.stringify(seen), (_, v) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) && Math.abs(Date.parse(v) - Date.parse(seen.now)) < 864e5 ? new Date(Date.parse(v) + shift).toISOString() : v)) as Watching;
  // The recording has ended: the last look repeats, as it did in the real run.
  const s = now.sites[0], extra = Math.floor((passed - frames.at(-1)![0]) / 4000);
  if (extra > 0) {
    const last = s.checks.at(-1)!, from = Date.parse(last.at);
    s.checks = [...s.checks, ...Array.from({ length: Math.min(extra, 60) }, (_, n) => ({ ...last, at: new Date(from + (n + 1) * 4000).toISOString() }))].slice(-60);
    s.total += extra;
    s.next_at = new Date(Date.now() + 4000 - ((passed - frames.at(-1)![0]) % 4000)).toISOString();
  }
  now.now = new Date().toISOString();
  return now;
}

export const readWatch = () => Response.json(frame());
export const readWatchCase = (id: string) => Object.values(films).map((f) => f.at(-1)![1].sites[0].case).find((c) => c?.id === id && c.closed_at);
export function breakPractice(fault: string | null) {
  film = fault ?? (film === "calm" || film.endsWith("-back") ? film : `${film}-back`);
  began = Date.now();
  return Response.json({});
}
export const refuseWatch = () => Response.json({ detail: "This preview cannot visit real websites. Break the practice site instead." }, { status: 422 });
