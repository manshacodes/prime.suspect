import { useLayoutEffect, useRef, useState } from "react";
import type { Suspect } from "./api";

type Line = { path: string; kind: Suspect["status"] };

/** Suspects on the left, the facts that settled them pinned on the right, string in between. */
export function Board({ suspects, meaning, answer }: {
  suspects: Suspect[]; meaning: (fact: string) => string; answer: (fact: string) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const facts = [...new Set(suspects.flatMap((s) => s.settled_by))];
  const links = suspects.flatMap((s, i) => s.settled_by.map((f) => ({ from: i, to: facts.indexOf(f), kind: s.status })));
  const key = JSON.stringify([links, suspects]);

  useLayoutEffect(() => {
    const board = box.current!;
    const draw = () => {
      const home = board.getBoundingClientRect();
      const pin = (name: string) => {
        const r = board.querySelector(`[data-pin="${name}"]`)!.getBoundingClientRect();
        return [r.left + r.width / 2 - home.left, r.top + r.height / 2 - home.top];
      };
      setLines(links.map(({ from, to, kind }) => {
        const [x1, y1] = pin(`s${from}`);
        const [x2, y2] = pin(`f${to}`);
        // Loose string hangs a little. On a phone the pins sit above each other, so it runs straight.
        const sag = Math.abs(x2 - x1) > 60 ? Math.max(y1, y2) + Math.abs(x2 - x1) * 0.06 : (y1 + y2) / 2;
        return { kind, path: `M${x1} ${y1} Q${(x1 + x2) / 2} ${sag} ${x2} ${y2}` };
      }));
    };
    draw();
    const watcher = new ResizeObserver(draw);
    watcher.observe(board);
    document.fonts.ready.then(draw);
    return () => watcher.disconnect();
  }, [key]);

  return (
    <div className="board" ref={box}>
      <ol className="rows">
        {suspects.map((s, i) => (
          <li key={s.name} className={s.status}>
            <span className="number">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <h3>{s.name}</h3>
              <ul>
                {s.evidence_for.map((e, k) => <li key={`f${k}`}><b>For</b><span>{e}</span></li>)}
                {s.evidence_against.map((e, k) => <li key={`a${k}`}><b>Against</b><span>{e}</span></li>)}
              </ul>
            </div>
            <span className="status">{s.status === "prime" ? "Prime suspect" : s.status === "cleared" ? "Cleared" : "Still open"}</span>
            <i className="pin" data-pin={`s${i}`} />
          </li>
        ))}
      </ol>
      <ul className="slips">
        {facts.map((f, i) => (
          <li key={f} className={suspects.some((s) => s.status === "prime" && s.settled_by.includes(f)) ? "prime" : "cleared"}><i className="pin" data-pin={`f${i}`} /><span>{meaning(f)}</span><b>{answer(f)}</b></li>
        ))}
      </ul>
      <svg className="strings" aria-hidden>
        {lines.map((l, i) => <path key={i} className={l.kind} d={l.path} />)}
      </svg>
    </div>
  );
}
