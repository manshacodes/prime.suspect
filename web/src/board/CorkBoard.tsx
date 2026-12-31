import { type CSSProperties, type PointerEvent as Press, useEffect, useMemo, useRef, useState } from "react";
import type { Case, Detective } from "../api";
import cork from "../art/cork.webp";
import pin from "../art/pin.webp";
import { PaperFace } from "./PaperFace";
import { Cord, type Spot } from "./string";
import { type Beat, type Paper, type Story, tell, WORLD } from "./story";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const STEP = 1 / 120;

/** Plays the case on the board, one beat at a time, and keeps up with it while it runs. */
export function useStory(c: Case, all: Detective) {
  const story = useMemo(() => tell(c, all), [c, all]);
  // An old case is shown finished. A case that is still open is played from the start.
  const [done, setDone] = useState<Set<string>>(() =>
    new Set(calm() || c.state === "resolved" || c.state === "closed" ? story.beats.map((b) => b.id) : []));
  const [lead, setLead] = useState<Beat>();
  const next = story.beats.find((b) => !done.has(b.id));
  const now = [...story.beats].reverse().find((b) => done.has(b.id));
  const waiting = story.beats.filter((b) => !done.has(b.id)).length;

  useEffect(() => {
    if (!next) return;
    const pause = !now ? 250 : now.ms * (waiting > 9 ? 0.72 : 1);
    // The camera sets off first, so the paper lands where you are already looking.
    const look = setTimeout(() => setLead(next), pause * 0.42);
    const timer = setTimeout(() => setDone((d) => new Set(d).add(next.id)), pause);
    return () => { clearTimeout(look); clearTimeout(timer); };
  }, [next?.id, now?.id]);

  return {
    story, done, now, look: next ? lead ?? now : now, playing: !!next,
    replay: () => setDone(new Set()),
    finish: () => setDone(new Set(story.beats.map((b) => b.id))),
  };
}

export function CorkBoard({ c, all, story, done, focus }: {
  c: Case; all: Detective; story: Story; done: Set<string>; focus?: { id: string; focus: string[] };
}) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const lamp = useRef<HTMLDivElement>(null);
  const strings = useRef<SVGSVGElement>(null);
  const cords = useRef(new Map<string, Cord>());
  const camera = useRef({ x: WORLD.w / 2, y: WORLD.h / 2, z: 0, tx: WORLD.w / 2, ty: WORLD.h / 2, tz: 0, mx: 0, my: 0 });
  const [moved, setMoved] = useState<Record<string, Spot>>({});
  const [front, setFront] = useState<string>();
  const [aim, setAim] = useState<string[] | null>(null); // where the person pointed the camera

  const papers = story.papers.filter((p) => done.has(p.id === "answer" ? "verdict" : p.id));
  const shown = new Set(papers.map((p) => p.id));
  const threads = story.threads.filter((t) => done.has(t.after) && shown.has(t.from) && shown.has(t.to));
  const place = (p: Paper): Spot => ({ x: p.x + (moved[p.id]?.x ?? 0), y: p.y + (moved[p.id]?.y ?? 0) });

  // The drawing loop reads the newest state from here, without restarting.
  const live = useRef({ papers, threads, place, done });
  live.current = { papers, threads, place, done };

  useEffect(() => setAim(null), [focus?.id]);
  const target = (aim ?? focus?.focus ?? []).join("|");

  useEffect(() => {
    const point = () => {
      if (!view.current) return; // A new case has just replaced this board.
      const { clientWidth: w, clientHeight: h } = view.current;
      const cam = camera.current;
      const cover = Math.max(w / WORLD.w, h / WORLD.h);
      const wide = w < 700 ? Math.max(0.3, h / WORLD.h) : Math.min(w / WORLD.w, h / WORLD.h);
      const list = target ? story.papers.filter((p) => target.split("|").includes(p.id)) : [];
      if (list.length) {
        const spots = list.map((p) => ({ ...live.current.place(p), w: p.w, h: p.h }));
        const left = Math.min(...spots.map((s) => s.x - s.w / 2)), right = Math.max(...spots.map((s) => s.x + s.w / 2));
        const top = Math.min(...spots.map((s) => s.y)), bottom = Math.max(...spots.map((s) => s.y + s.h));
        cam.tz = Math.max(wide, Math.min(cover * 1.6, (w * 0.7) / (right - left), (h * 0.84) / (bottom - top)));
        cam.tx = (left + right) / 2;
        cam.ty = (top + bottom) / 2;
      } else {
        cam.tz = wide; cam.tx = WORLD.w / 2; cam.ty = WORLD.h / 2;
      }
      hold(cam, w, h);
      if (!cam.z || calm()) { cam.z = cam.tz * (calm() ? 1 : 0.92); cam.x = cam.tx; cam.y = cam.ty; }
    };
    point();
    const watcher = new ResizeObserver(point);
    watcher.observe(view.current!);
    return () => watcher.disconnect();
  }, [target]);

  useEffect(() => {
    let handle = 0, before = performance.now(), spare = 0;
    const still = calm();
    const draw = (t: number) => {
      if (!view.current) return; // A new case has just replaced this board.
      handle = requestAnimationFrame(draw);
      const dt = Math.min(0.2, (t - before) / 1000);
      before = t;
      const cam = camera.current;
      const { clientWidth: w, clientHeight: h } = view.current;
      const ease = still ? 1 : 1 - Math.exp(-dt * 3.8);
      cam.x += (cam.tx - cam.x) * ease;
      cam.y += (cam.ty - cam.y) * ease;
      cam.z += (cam.tz - cam.z) * ease;
      const sway = still ? 0 : 1;
      const rx = sway * (Math.sin(t / 3100) * 0.7 - cam.my * 2.6), ry = sway * (Math.cos(t / 3900) * 0.9 + cam.mx * 3.4);
      world.current!.style.transform =
        `translate(${w / 2}px, ${h / 2}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${cam.z * 1.03}) translate(${-cam.x}px, ${-cam.y}px)`;
      lamp.current!.style.transform = `translate(${sway * Math.sin(t / 1700) * 2.2}%, ${sway * Math.cos(t / 2300) * 1.2}%)`;

      const now = live.current;
      const where = (id: string, low?: boolean): Spot => {
        const p = now.papers.find((x) => x.id === id)!;
        const spot = now.place(p);
        if (!low) return spot;
        const a = (p.tilt * Math.PI) / 180;
        return { x: spot.x - Math.sin(a) * (p.h - 58), y: spot.y + Math.cos(a) * (p.h - 58) };
      };
      const wanted = new Set(now.threads.map((x) => x.id));
      for (const id of cords.current.keys()) if (!wanted.has(id)) cords.current.delete(id);
      spare = Math.min(spare + dt, 0.05);
      const steps = still ? 90 : Math.floor(spare / STEP);
      spare -= Math.floor(spare / STEP) * STEP;
      for (const thread of now.threads) {
        const from = where(thread.from, thread.low), to = where(thread.to);
        let cord = cords.current.get(thread.id);
        if (!cord) {
          cord = new Cord(from, to, still);
          cords.current.set(thread.id, cord);
        }
        if (thread.cut && now.done.has(thread.cut)) cord.cut();
        for (let i = 0; i < steps; i++) cord.step(STEP, from, to);
        const d = cord.path();
        strings.current!.querySelectorAll(`[data-cord="${CSS.escape(thread.id)}"]`).forEach((el) => el.setAttribute("d", d));
      }
    };
    handle = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(handle);
  }, []);

  // A paper landing shakes the string a little.
  useEffect(() => { for (const cord of cords.current.values()) cord.nudge(5); }, [papers.length]);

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
      hold(cam, box.width, box.height);
    }
  };
  const drop = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.id && d.far < 8) setAim((a) => (a?.[0] === d.id ? [] : [d.id!]));
  };

  return (
    <div className="corkboard" ref={view} onPointerDown={press()} onPointerMove={move} onPointerUp={drop} onPointerCancel={() => { drag.current = null; }}>
      <div className="world" ref={world} style={{ width: WORLD.w, height: WORLD.h }}>
        <img src={cork} alt="" draggable={false} />
        {papers.map((p) => {
          const at = place(p);
          return (
            <article
              key={p.id} tabIndex={0} aria-label={nameOf(p)}
              className={`paper ${p.kind} ${stateOf(p, c, done)}`}
              style={{ left: at.x - p.w / 2, top: at.y - 34, width: p.w, height: p.h, zIndex: p.id === front ? 3 : p.kind === "sticky" ? 2 : 1, "--tilt": `${p.tilt}deg` } as CSSProperties}
              onPointerDown={press(p.id)}
              onKeyDown={(e) => { if (e.key === "Enter") setAim((a) => (a?.[0] === p.id ? [] : [p.id])); }}
            >
              <PaperFace p={p} c={c} all={all} done={done} />
            </article>
          );
        })}
        <svg className="cords" ref={strings} viewBox={`0 0 ${WORLD.w} ${WORLD.h}`} aria-hidden>
          {threads.map((t) => (
            <g key={t.id} className={`${t.dull ? "dull" : ""} ${t.cut && done.has(t.cut) ? "cut" : ""}`}>
              <path data-cord={t.id} className="shade" />
              <path data-cord={t.id} className="core" />
              <path data-cord={t.id} className="twist" />
            </g>
          ))}
        </svg>
        {papers.filter((p) => p.kind !== "sticky" && p.kind !== "news").map((p) => {
          const at = place(p);
          const low = threads.some((t) => t.low && t.from === p.id);
          const a = (p.tilt * Math.PI) / 180;
          return [
            <img key={p.id} className={`tack ${threads.some((t) => t.to === p.id || (t.from === p.id && !t.low)) ? "" : TACKS[p.id.length % TACKS.length]}`} src={pin} alt="" draggable={false} style={{ left: at.x, top: at.y }} />,
            low && <img key={`${p.id}-low`} className="tack" src={pin} alt="" draggable={false} style={{ left: at.x - Math.sin(a) * (p.h - 58), top: at.y + Math.cos(a) * (p.h - 58) }} />,
          ];
        })}
      </div>
      <div className="lamp" ref={lamp} />
      <button type="button" className="whole" onPointerDown={(e) => e.stopPropagation()} onClick={() => setAim([])}>See the whole board</button>
    </div>
  );
}

/** Red pins hold string. The others came out of whatever box was open. */
const TACKS = ["steel", "blue", "", "yellow"];

/** Keeps the camera on the board. */
function hold(cam: { tx: number; ty: number; tz: number }, w: number, h: number) {
  const keep = (v: number, size: number, seen: number) => (seen >= size ? size / 2 : Math.min(size - seen / 2, Math.max(seen / 2, v)));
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
    default: return p.result.about;
  }
}

function stateOf(p: Paper, c: Case, done: Set<string>): string {
  if (p.kind !== "photo") return "";
  if (p.suspect?.status === "cleared" && done.has(`${p.id}:settled`)) return "cleared";
  if (c.verdict && done.has("verdict") && (!p.suspect || p.suspect.status === "prime")) return "prime";
  return "";
}
