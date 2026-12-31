import { type CSSProperties, type PointerEvent as Press, useEffect, useMemo, useRef, useState } from "react";
import type { Case, Detective } from "../api";
import wall from "../art/newsprint.webp";
import { PaperFace } from "./PaperFace";
import { type Beat, type Paper, type Story, tell, WORLD } from "./story";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays the case on the board, one beat at a time, and keeps up with it while it runs. */
export function useStory(c: Case, all: Detective, edit: (story: Story, c: Case, all: Detective) => Story = (story) => story, fresh = false) {
  const story = useMemo(() => edit(tell(c, all), c, all), [c, all]);
  // A case from more than a minute ago is shown finished, unless the story asks for it fresh. A new one is played from the start.
  const [done, setDone] = useState<Set<string>>(() =>
    new Set(calm() || c.state === "resolved" || c.state === "closed" || (!fresh && Date.now() - Date.parse(c.opened_at) > 60_000) ? story.beats.map((b) => b.id) : []));
  const [lead, setLead] = useState<Beat>();
  const next = story.beats.find((b) => !done.has(b.id));
  const now = [...story.beats].reverse().find((b) => done.has(b.id));
  const waiting = story.beats.filter((b) => !done.has(b.id)).length;

  useEffect(() => {
    if (!next) return;
    const pause = !now ? 250 : now.ms * (waiting > 9 && !fresh ? 0.72 : 1);
    // The camera sets off first, so the paper lands where you are already looking.
    const look = setTimeout(() => setLead(next), fresh ? Math.max(0, pause - 460) : pause * 0.42);
    const timer = setTimeout(() => setDone((d) => new Set(d).add(next.id)), pause);
    return () => { clearTimeout(look); clearTimeout(timer); };
  }, [next?.id, now?.id]);

  return {
    story, done, now, look: next ? lead ?? now : now, playing: !!next,
    replay: () => setDone(new Set()),
    finish: () => setDone(new Set(story.beats.map((b) => b.id))),
  };
}

type Spot = { x: number; y: number };

/** Room for the menu, which hangs over the top of the wall. */
const menu = () => (innerWidth < 701 ? 8 : 4.2) * parseFloat(getComputedStyle(document.documentElement).fontSize);

export function Board({ c, all, story, done, focus, jump, near = 1.12 }: {
  c: Case; all: Detective; story: Story; done: Set<string>; focus?: { id: string; focus: string[] };
  jump: { to: string[] } | null; // where the strip below sends the camera
  near?: number; // how close the camera may lean in while the case plays
}) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const lamp = useRef<HTMLDivElement>(null);
  const camera = useRef({ x: WORLD.w / 2, y: WORLD.h / 2, z: 0, tx: WORLD.w / 2, ty: WORLD.h / 2, tz: 0, mx: 0, my: 0, shake: 0, menu: 0 });
  const [moved, setMoved] = useState<Record<string, Spot>>({});
  const [front, setFront] = useState<string>();
  const [aim, setAim] = useState<string[] | null>(null); // where the person pointed the camera

  const [hover, setHover] = useState<string>();

  const papers = story.papers.filter((p) => done.has(p.id === "answer" ? "verdict" : p.id));
  const shown = new Set(papers.map((p) => p.id));
  const threads = story.threads.filter((t) => done.has(t.after) && shown.has(t.from) && shown.has(t.to));
  const place = (p: Paper): Spot => ({ x: p.x + (moved[p.id]?.x ?? 0), y: p.y + (moved[p.id]?.y ?? 0) });

  // The drawing loop reads the newest state from here, without restarting.
  const live = useRef({ place });
  live.current = { place };

  useEffect(() => setAim(null), [focus?.id]);
  useEffect(() => { if (jump) setAim(jump.to); }, [jump]);
  const target = (aim ?? focus?.focus ?? []).join("|");

  useEffect(() => {
    const point = () => {
      if (!view.current) return; // A new case has just replaced this board.
      const cam = camera.current;
      cam.menu = menu();
      const w = view.current.clientWidth, h = view.current.clientHeight - cam.menu;
      const cover = Math.max(w / WORLD.w, h / WORLD.h);
      const wide = w < 700 ? Math.max(0.3, h / WORLD.h) : Math.min(w / WORLD.w, h / WORLD.h);
      const list = target ? story.papers.filter((p) => target.split("|").includes(p.id)) : [];
      if (list.length) {
        const spots = list.map((p) => ({ ...live.current.place(p), w: p.w, h: p.h }));
        const left = Math.min(...spots.map((s) => s.x - s.w / 2)), right = Math.max(...spots.map((s) => s.x + s.w / 2));
        const top = Math.min(...spots.map((s) => s.y)), bottom = Math.max(...spots.map((s) => s.y + s.h));
        cam.tz = Math.max(wide, Math.min(cover * 1.6, (w * 0.7) / (right - left), (h * 0.84) / (bottom - top)));
        // While the case plays, the camera only leans in this far. A click goes closer.
        if (!aim && w >= 700) cam.tz = Math.min(cam.tz, wide * near);
        cam.tx = (left + right) / 2;
        cam.ty = (top + bottom) / 2;
      } else {
        cam.tz = wide; cam.tx = WORLD.w / 2; cam.ty = WORLD.h / 2;
      }
      hold(cam, w, h, near > 1.5 && !aim ? 0.24 : 0);
      if (!cam.z || calm()) { cam.z = cam.tz * (calm() ? 1 : 0.92); cam.x = cam.tx; cam.y = cam.ty; }
    };
    point();
    const watcher = new ResizeObserver(point);
    watcher.observe(view.current!);
    return () => watcher.disconnect();
  }, [target, !!aim]);

  useEffect(() => {
    let handle = 0, before = performance.now();
    const still = calm();
    const draw = (t: number) => {
      if (!view.current) return; // A new case has just replaced this board.
      handle = requestAnimationFrame(draw);
      const dt = Math.min(0.2, (t - before) / 1000);
      before = t;
      const cam = camera.current;
      const w = view.current.clientWidth, h = view.current.clientHeight + cam.menu;
      const ease = still ? 1 : 1 - Math.exp(-dt * (near > 1.5 ? 6.5 : 3.8));
      cam.x += (cam.tx - cam.x) * ease;
      cam.y += (cam.ty - cam.y) * ease;
      cam.z += (cam.tz - cam.z) * ease;
      const sway = still ? 0 : 1;
      const rx = sway * (Math.sin(t / 3100) * 0.7 - cam.my * 2.6), ry = sway * (Math.cos(t / 3900) * 0.9 + cam.mx * 3.4);
      cam.shake *= Math.exp(-dt * 9);
      const knock = still ? 0 : cam.shake * 7;
      world.current!.style.transform =
        `translate(${w / 2 + knock * Math.sin(t / 11)}px, ${h / 2 + knock * Math.cos(t / 13)}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${cam.z * 1.03}) translate(${-cam.x}px, ${-cam.y}px)`;
      lamp.current!.style.transform = `translate(${sway * Math.sin(t / 1700) * 2.2}%, ${sway * Math.cos(t / 2300) * 1.2}%)`;
    };
    handle = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(handle);
  }, []);

  // Every clipping that lands gives the wall a knock.
  useEffect(() => { if (papers.length > 1) camera.current.shake = 1; }, [papers.length]);

  const drag = useRef<{ id?: string; x: number; y: number; far: number } | null>(null);
  const press = (id?: string) => (e: Press) => {
    if (e.button || (e.target as Element).closest("a")) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { id, x: e.clientX, y: e.clientY, far: 0 };
    if (id) setFront(id);
  };
  const move = (e: Press) => {
    const cam = camera.current;
    const box = view.current!.getBoundingClientRect();
    const paper = (e.target as Element).closest<HTMLElement>(".paper");
    if (e.pointerType === "mouse" && !drag.current) {
      setHover(paper?.dataset.id);
      if (paper) {
        // The clipping bends towards the pointer, like a page being pressed.
        const p = paper.getBoundingClientRect();
        const px = (e.clientX - p.left) / p.width - 0.5, py = (e.clientY - p.top) / p.height - 0.5;
        paper.style.setProperty("--bend", `${(-py).toFixed(3)} ${px.toFixed(3)} 0.001 ${(Math.hypot(px, py) * 24).toFixed(1)}deg`);
      }
    }
    if (e.pointerType === "mouse") { cam.mx = (e.clientX - box.left) / box.width - 0.5; cam.my = (e.clientY - box.top) / box.height - 0.5; }
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / cam.z, dy = (e.clientY - d.y) / cam.z;
    d.far += Math.abs(dx) + Math.abs(dy);
    d.x = e.clientX; d.y = e.clientY;
    if (d.id) {
      const id = d.id;
      setMoved((m) => ({ ...m, [id]: { x: (m[id]?.x ?? 0) + dx, y: (m[id]?.y ?? 0) + dy } }));
    } else {
      cam.tx -= dx; cam.ty -= dy;
      hold(cam, box.width, box.height - cam.menu);
    }
  };
  const drop = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.id && d.far < 8) setAim((a) => (a?.[0] === d.id ? [] : [d.id!]));
  };

  return (
    <div className="board" ref={view} onPointerDown={press()} onPointerMove={move} onPointerLeave={() => setHover(undefined)} onPointerUp={drop} onPointerCancel={() => { drag.current = null; }}>
      <div className="world" ref={world} style={{ width: WORLD.w, height: WORLD.h }}>
        <img className="old" src={wall} alt="" draggable={false} />
        {papers.map((p) => {
          const at = place(p);
          return (
            <article
              key={p.id} data-id={p.id} tabIndex={0} aria-label={nameOf(p)}
              className={`paper ${p.kind} ${stateOf(p, c, done)}`}
              style={{ left: at.x - p.w / 2, top: at.y - 34, width: p.w, height: p.h, zIndex: p.id === hover ? 4 : p.id === front ? 3 : 1, "--tilt": `${p.tilt}deg` } as CSSProperties}
              onPointerDown={press(p.id)}
              onKeyDown={(e) => { if (e.key === "Enter") setAim((a) => (a?.[0] === p.id ? [] : [p.id])); }}
            >
              <PaperFace p={p} c={c} all={all} done={done} />
            </article>
          );
        })}
        <svg className="arrows" viewBox={`0 0 ${WORLD.w} ${WORLD.h}`} aria-hidden>
          {threads.map((t) => {
            const [from, to] = [t.from, t.to].map((id) => { const p = papers.find((x) => x.id === id)!; return { ...place(p), w: p.w, h: p.h }; });
            const { line, head } = arrow(from, to, t.id.length);
            return (
              <g key={t.id} className={`${t.dull ? "dull" : ""} ${hover && (t.from === hover || t.to === hover) ? "lit" : ""} ${t.cut && done.has(t.cut) ? "cut" : ""}`}>
                <path pathLength="1" d={line} /><path pathLength="1" className="head" d={head} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="lamp" ref={lamp} />
      <button type="button" className="whole" onPointerDown={(e) => e.stopPropagation()} onClick={() => setAim([])}>See the whole board</button>
    </div>
  );
}

type Box = Spot & { w: number; h: number };

/** A quick marker arrow from the edge of one clipping to the edge of another. Long ones get a curl. */
function arrow(from: Box, to: Box, seed: number) {
  const a = { x: from.x, y: from.y + from.h / 2 }, b = { x: to.x, y: to.y + to.h / 2 };
  const edge = (c: Spot, box: Box, toward: Spot, inset: number): Spot => {
    const dx = toward.x - c.x, dy = toward.y - c.y;
    const k = Math.min(1, (box.w / 2 - inset) / (Math.abs(dx) || 1), (box.h / 2 - inset) / (Math.abs(dy) || 1));
    return { x: c.x + dx * k, y: c.y + dy * k };
  };
  const p = edge(a, from, b, 42), q = edge(b, to, a, 34);
  const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, side = seed % 2 ? 1 : -1, bow = Math.min(90, len * 0.24) * side;
  const at = (k: number, off: number) => `${(p.x + dx * k - uy * off).toFixed(1)} ${(p.y + dy * k + ux * off).toFixed(1)}`;
  const curl = Math.min(56, len * 0.1);
  const line = len > 620
    ? `M${at(0, 0)}C${at(0.14, bow)} ${at(0.3, bow * 1.1)} ${at(0.42, bow * 0.5)}c${(ux * curl * 1.9 + uy * curl * 1.6).toFixed(1)} ${(uy * curl * 1.9 - ux * curl * 1.6).toFixed(1)} ${(-ux * curl * 2 + uy * curl * 2.4).toFixed(1)} ${(-uy * curl * 2 - ux * curl * 2.4).toFixed(1)} ${(-ux * curl * 0.4).toFixed(1)} ${(-uy * curl * 0.4).toFixed(1)}S${at(0.8, bow * 0.7)} ${at(1, 0)}`
    : `M${at(0, 0)}C${at(0.25, bow)} ${at(0.7, bow * 1.25)} ${at(1, 0)}`;
  // The head points the way the line arrives.
  const hx = dx * 0.3 + uy * bow * 1.25, hy = dy * 0.3 - ux * bow * 1.25, hl = Math.hypot(hx, hy) || 1, size = Math.min(54, 22 + len * 0.1);
  const wing = (turn: number) => {
    const c = Math.cos(turn), n = Math.sin(turn);
    return `${(q.x - ((hx * c - hy * n) / hl) * size).toFixed(1)} ${(q.y - ((hx * n + hy * c) / hl) * size).toFixed(1)}`;
  };
  return { line, head: `M${wing(0.62)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}L${wing(-0.52)}` };
}

/** Keeps the camera on the board. With some slack it may look a little past the edge, so a clipping there still ends up in the middle. */
function hold(cam: { tx: number; ty: number; tz: number }, w: number, h: number, slack = 0) {
  const keep = (v: number, size: number, seen: number) => (seen >= size * (1 + 2 * slack) ? size / 2 : Math.min(size * (1 + slack) - seen / 2, Math.max(seen / 2 - size * slack, v)));
  cam.tx = keep(cam.tx, WORLD.w, w / cam.tz);
  cam.ty = keep(cam.ty, WORLD.h, h / cam.tz);
}

function nameOf(p: Paper): string {
  switch (p.kind) {
    case "incident": return "The incident";
    case "file": return `Saved check ${p.tried.id}`;
    case "photo": return p.suspect ? `Suspect: ${p.name}` : `Answer: ${p.name}`;
    case "news": return "Web search by Tavily";
    case "sticky": return "The sceptic";
    case "order": return "The repair order";
    case "nebius": return "The question to Nebius";
    default: return p.result.about;
  }
}

function stateOf(p: Paper, c: Case, done: Set<string>): string {
  if (p.kind !== "photo") return "";
  if (p.suspect?.status === "cleared" && done.has(`${p.id}:settled`)) return "cleared";
  if (c.verdict && done.has("verdict") && (!p.suspect || p.suspect.status === "prime")) return "prime";
  return "";
}
