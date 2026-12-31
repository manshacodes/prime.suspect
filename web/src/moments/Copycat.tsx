/* The moment an old fix is refused: it looks like a case we know, but the facts are different.
   Every row and sentence comes from the saved check that was tried in this case. */
import { type PointerEvent, useRef } from "react";
import type { Case, Detective } from "../api";
import { capital, yes } from "../facts";
import { Stamp } from "../print";
import empty from "./art/photo-empty.webp";
import full from "./art/photo-full.webp";
import jam from "./art/photo-jam.webp";
import taken from "./art/photo-taken.webp";
import who from "./art/photo-who.webp";
import "./moments.css";

/** The picture of the last culprit, by the fix that worked on it. */
const LAST: Record<string, { picture: string; about: string }> = {
  clear_firework_cache: { picture: full, about: "The line was full." },
  restore_worker_queue: { picture: empty, about: "Nobody was collecting." },
  free_database_connections: { picture: taken, about: "Every window was taken." },
  set_broken_call_aside: { picture: jam, about: "Something blocked the way." },
};

/** The saved check that was refused in this case, if every one of them was. */
export function refusedIn(c?: Case) {
  return c && c.saved_tried.length && !c.saved_tried.some((t) => t.matched) ? c.saved_tried[c.saved_tried.length - 1] : undefined;
}

export function Copycat({ c, all, onNext }: { c: Case; all: Detective; onNext: () => void }) {
  const root = useRef<HTMLElement>(null);
  const tried = refusedIn(c);
  if (!tried) return null;
  const fix = all.saved_checks.find((s) => s.id === tried.id)?.fix ?? "";
  const last = LAST[fix] ?? { picture: full, about: tried.cause };
  const others = c.saved_tried.length - 1;
  const unsure = tried.compared.some((f) => f.seen === null) && !tried.compared.some((f) => f.seen !== null && f.seen !== f.expected);
  const rows = [...tried.compared].sort((a, b) => Number(a.seen !== a.expected) - Number(b.seen !== b.expected)).slice(-3);

  // A lamp follows the pointer, and the papers lean a little.
  const move = (e: PointerEvent) => {
    const b = root.current!.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    root.current!.style.setProperty("--x", `${x * 100}%`); root.current!.style.setProperty("--y", `${y * 100}%`); root.current!.style.setProperty("--lean", String(x - 0.5));
  };

  return (
    <section className="copycat" ref={root} onPointerMove={move}>
      <div className="wall">
        <h1><span>Same symptom.</span> <span>New culprit.</span></h1>
        <figure className="print one"><img src={last.picture} alt="" /><figcaption><b>Last time.</b> {last.about}</figcaption><Stamp text="Refused" /></figure>
        <figure className="print two"><img src={who} alt="" /><i aria-hidden>?</i><figcaption><b>Tonight.</b> Who is it this time?</figcaption></figure>
        <div className="signs">
          <table>
            <thead><tr><th scope="col">The signs</th><th scope="col">Last time</th><th scope="col">Tonight</th></tr></thead>
            <tbody>
              <tr><th scope="row">New calls connect</th><td>No</td><td>No</td></tr>
              {rows.map((f) => <tr key={f.fact} className={f.seen === f.expected ? "" : "differs"}><th scope="row">{capital(f.meaning)}</th><td>{capital(yes(f.expected))}</td><td><b>{capital(yes(f.seen))}</b></td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="refusal">
          <h2>Old fix refused</h2>
          <p>{others ? `${c.saved_tried.length} old fixes were tried on paper. The last one` : "Last time the answer"} was “{all.fixes[fix]?.label ?? tried.cause}”. {unsure ? "One fact could not be checked tonight, so it won't be used." : "Tonight the facts are different, so it would not help."}</p>
          <p><b>AI used to spot this: none</b><br />A saved check compared the facts.</p>
          <p><b>Still a mystery</b><br />Calls are not connecting. Who did it this time?</p>
          <button className="press" onClick={onNext}>Find the new culprit</button>
          <small>{all.connected.mock ? "Nebius names suspects (a mock stands in for now)" : "Nebius names suspects"}.{all.connected.tavily && " Tavily searches the web."} You approve the fix.</small>
        </div>
        <svg className="string" viewBox="0 0 1440 900" aria-hidden>
          <path className="shade" pathLength="1" d="M275 252Q500 292 721 258Q960 278 1195 247" /><path pathLength="1" d="M275 241Q500 279 721 247Q960 266 1195 236" />
          {[[275, 241], [721, 247], [1195, 236]].map(([x, y], i) => <g key={x} className={`pin p${i}`}><ellipse cx={x - 9} cy={y + 13} rx="10" ry="7" /><circle cx={x} cy={y} r="9.5" /><circle cx={x + 2} cy={y - 2} r="5.5" /></g>)}
        </svg>
      </div>
    </section>
  );
}
