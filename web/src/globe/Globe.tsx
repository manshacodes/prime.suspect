import { type PointerEvent as Press, useEffect, useRef, useState } from "react";
import { CITIES, type City, cityOf } from "./cities";
import { axes, earth, project, unit, type Vec, type View } from "./earth";

export type Line = { id: string; from: string; to: string; state: "calling" | "connected" | "refused"; mine?: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; fade: number; colour: string; size: number };

const COLOURS = ["#ffc247", "#ff5a4a", "#ff4b9d", "#4cc9ff", "#a06bff", "#ffe39a"];
const RED = "#e30613", CREAM = "#efe8d8";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The globe with its calls. "party" is what the public sees, "watch" is what the engineer sees. */
export function Globe({ mood, lines, look, midnight, party, alarm, onCity }: {
  mood: "party" | "watch"; lines: Line[]; look: [string, string] | null;
  midnight: number; // the longitude where it is midnight now
  party?: boolean; alarm?: boolean; onCity?: (city: City) => void;
}) {
  const base = useRef<HTMLCanvasElement>(null), fire = useRef<HTMLCanvasElement>(null), wires = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState<{ city: City; x: number; y: number } | null>(null);
  const live = useRef({ lines, look, midnight, party, alarm });
  live.current = { lines, look, midnight, party, alarm };
  const view = useRef<View>({ x: 0, y: 0, r: 1, lng: 60, lat: 18, roll: 0, tilt: 0 });
  const pull = useRef({ lng: 0, lat: 0, x: 0, y: 0, held: false });

  useEffect(() => {
    const paint = earth(base.current!);
    const sparks = fire.current!.getContext("2d")!, pen = wires.current!.getContext("2d")!;
    const still = calm(), born = new Map<string, number>(), lit = new Map<string, number>();
    const any = (a: number, b: number) => a + Math.random() * (b - a);
    let bits: Spark[] = [], handle = 0, before = performance.now(), wait = 1, drift = 0, w = 0, h = 0, scale = 1;

    const burst = (x: number, y: number, power: number, colour: string, count = 90) => {
      for (let i = 0; i < count; i++) {
        const turn = any(0, 6.283), speed = power * Math.sqrt(any(0.05, 1));
        bits.push({ x, y, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed, life: 1, fade: any(0.5, 1), colour: i % 9 ? colour : "#fff8e6", size: any(1.2, 2.8) });
      }
      const glow = sparks.createRadialGradient(x, y, 0, x, y, power);
      glow.addColorStop(0, `${colour}66`); glow.addColorStop(1, "transparent");
      sparks.fillStyle = glow; sparks.fillRect(x - power, y - power, power * 2, power * 2);
    };

    const draw = (now: number) => {
      handle = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - before) / 1000), t = now / 1000;
      before = now;
      const box = wires.current!;
      if (w !== box.clientWidth || h !== box.clientHeight) {
        w = box.clientWidth; h = box.clientHeight; scale = Math.min(devicePixelRatio, 1.5);
        for (const c of [base.current!, fire.current!, wires.current!]) { c.width = w * scale; c.height = h * scale; }
        sparks.setTransform(scale, 0, 0, scale, 0, 0); pen.setTransform(scale, 0, 0, scale, 0, 0);
      }
      const s = live.current, v = view.current, watch = mood === "watch";

      // Turn towards the two cities, and lean so that the call runs across the screen.
      const [a, b] = s.look ? s.look.map((id) => { const c = cityOf(id); return unit(c.lat, c.lng); }) : [];
      let lng = 62 + Math.sin(t / 23) * 34, lat = 20, roll = 0;
      if (a && b) {
        const m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], size = Math.hypot(...m);
        const c = size < 0.15 ? a : (m.map((x) => x / size) as Vec);
        lng = Math.atan2(c[0], c[2]) * 57.2958; lat = Math.max(-35, Math.min(52, Math.asin(c[1]) * 57.2958));
        const flat = axes({ ...v, lng, lat, roll: 0, tilt: 0 });
        const from = project(a, 1, { ...v, x: 0, y: 0, r: 1 }, flat), to = project(b, 1, { ...v, x: 0, y: 0, r: 1 }, flat);
        roll = Math.atan2(-(to.y - from.y), to.x - from.x);
        if (roll > Math.PI / 2) roll -= Math.PI; if (roll < -Math.PI / 2) roll += Math.PI;
        roll = Math.max(-0.5, Math.min(0.5, roll * 0.75));
      }
      if (!pull.current.held) { pull.current.lng *= Math.exp(-dt * 0.25); pull.current.lat *= Math.exp(-dt * 0.25); }
      const ease = still || !drift ? 1 : 1 - Math.exp(-dt * 1.9);
      drift = 1;
      const gap = ((lng + pull.current.lng - v.lng + 540) % 360 + 360) % 360 - 180;
      v.lng += gap * ease; v.lat += (lat + pull.current.lat - v.lat) * ease; v.roll += (roll - v.roll) * ease;
      const phone = w < 700;
      if (watch) { v.r = Math.min(h * 0.385, w * 0.24); v.x = w / 2; v.y = h * 0.53; v.tilt = 0.12; if (phone) { v.r = w * 0.42; v.y = h * 0.36; } }
      else { v.r = phone ? w * 0.72 : Math.min(w * 0.42, h * 0.74); v.x = w / 2; v.y = phone ? h * 0.66 : h * 0.4 + v.r; v.tilt = 0.88; }
      const ax = axes(v);
      paint?.(v, ax, { midnight: s.midnight, watch, time: t, alarm: s.alarm ? 1 : 0, scale });

      // The calls.
      pen.clearRect(0, 0, w, h);
      pen.lineCap = "round";
      if (!watch) pen.globalCompositeOperation = "lighter";
      const ids = new Set(s.lines.map((l) => l.id));
      for (const k of born.keys()) if (!ids.has(k)) { born.delete(k); lit.delete(k); }
      s.lines.forEach((l) => {
        if (!born.has(l.id)) born.set(l.id, t);
        const age = t - born.get(l.id)!;
        const p = unit(cityOf(l.from).lat, cityOf(l.from).lng), q = unit(cityOf(l.to).lat, cityOf(l.to).lng);
        const wide = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) || 0.001;
        const rise = 0.03 + wide * 0.1;
        const spot = (k: number) => {
          const i = Math.sin((1 - k) * wide) / Math.sin(wide), j = Math.sin(k * wide) / Math.sin(wide);
          return project([p[0] * i + q[0] * j, p[1] * i + q[1] * j, p[2] * i + q[2] * j], 1 + Math.sin(k * Math.PI) * rise, v, ax);
        };
        const colour = l.state === "refused" ? RED : watch ? CREAM : l.mine ? "#ffe9b0" : COLOURS[[...l.id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLOURS.length];
        // A call that is still ringing reaches out and falls back. A connected one goes all the way.
        let reach = Math.min(1, age / 1.1);
        if (l.state === "calling") reach = Math.min(age / 1.1, 0.58 + Math.sin(t * 2.6) * 0.07);
        if (l.state === "refused") reach = Math.min(reach, 0.5);
        if (l.state === "connected" && !lit.has(l.id)) lit.set(l.id, t);
        const since = l.state === "connected" ? t - lit.get(l.id)! : 0;
        if (l.state === "connected" && age > 1.1) reach = Math.min(1, 0.58 + since / 0.5);
        const strokes: [number, number][] = watch ? [[l.mine ? 2.4 : 1.4, l.mine ? 1 : 0.75]] : l.mine ? [[13, 0.13], [6, 0.32], [2.4, 1]] : [[7, 0.1], [1.5, 0.75]];
        for (const [width, alpha] of strokes) {
          pen.strokeStyle = colour; pen.lineWidth = width; pen.globalAlpha = alpha;
          pen.setLineDash(l.state === "calling" && width < 3 ? [2, 8] : []);
          pen.beginPath();
          let on = false;
          for (let i = 0; i <= 48; i++) {
            const at = spot((i / 48) * reach);
            if (!at.seen) { on = false; continue; }
            if (on) pen.lineTo(at.x, at.y); else pen.moveTo(at.x, at.y);
            on = true;
          }
          pen.stroke();
        }
        pen.setLineDash([]);
        // A light runs along the line for as long as they talk.
        if (l.state === "connected" && !still) for (const shift of l.mine ? [0, 0.5] : [0]) {
          const at = spot(((t * 0.32 + shift + age * 0) % 1) * reach);
          if (at.seen) { pen.globalAlpha = 1; pen.fillStyle = watch ? CREAM : "#fffaf0"; pen.beginPath(); pen.arc(at.x, at.y, l.mine ? 3.6 : 2, 0, 7); pen.fill(); }
        }
        for (const [k, e] of [[0, p], [1, q]] as [number, Vec][]) {
          const at = project(e, 1.002, v, ax);
          if (!at.seen || at.z < 0) continue;
          const beat = l.mine ? 1 + 0.35 * Math.sin(t * 4 + k * 2) : 1;
          pen.fillStyle = colour; pen.globalAlpha = 1; pen.beginPath(); pen.arc(at.x, at.y, l.mine ? 4 : 2.4, 0, 7); pen.fill();
          pen.globalAlpha = 0.3; pen.beginPath(); pen.arc(at.x, at.y, (l.mine ? 13 : 7) * beat, 0, 7); watch ? (pen.strokeStyle = colour, pen.lineWidth = 1, pen.stroke()) : pen.fill();
          if (!watch && l.state === "connected" && since < dt * 1.5 + 0.02 && age > 0.6) burst(at.x, at.y - 26, l.mine ? 250 : 120, colour, l.mine ? 170 : 60);
          if (l.mine) {
            const name = cityOf(k ? l.to : l.from).name;
            pen.globalAlpha = 1; pen.globalCompositeOperation = "source-over"; pen.font = `600 ${phone ? 14 : 17}px "Archivo Variable", sans-serif`; pen.textAlign = "center";
            pen.shadowColor = "#000"; pen.shadowBlur = 8; pen.fillStyle = "#fff"; pen.fillText(name, at.x, at.y + 30); pen.shadowBlur = 0;
            if (!watch) pen.globalCompositeOperation = "lighter";
          }
        }
      });
      pen.globalAlpha = 1; pen.globalCompositeOperation = "source-over";

      // Fireworks behind the horizon, more of them after midnight.
      if (!watch && !still) {
        sparks.globalCompositeOperation = "destination-out";
        sparks.fillStyle = `rgb(0 0 0 / ${1 - 0.09 ** dt})`; sparks.fillRect(0, 0, w, h);
        sparks.globalCompositeOperation = "lighter";
        wait -= dt;
        if (wait < 0) {
          wait = s.party ? any(0.12, 0.4) : any(0.3, 0.85);
          const side = Math.random() < 0.5 ? any(0.03, 0.27) : any(0.73, 0.97);
          burst((s.party ? any(0.05, 0.95) : side) * w, any(0.14, 0.5) * h, any(0.2, 0.42) * h, COLOURS[Math.floor(any(0, COLOURS.length))], 120);
        }
        for (const p of bits) {
          const [ox, oy] = [p.x, p.y];
          p.vx *= 0.14 ** dt; p.vy = p.vy * 0.14 ** dt + 60 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.life -= p.fade * dt;
          sparks.globalAlpha = Math.max(0, p.life); sparks.strokeStyle = p.colour; sparks.lineWidth = p.size;
          sparks.beginPath(); sparks.moveTo(ox, oy); sparks.lineTo(p.x, p.y); sparks.stroke();
        }
        sparks.globalAlpha = 1;
        bits = bits.filter((p) => p.life > 0);
      }
    };
    handle = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(handle);
  }, [mood]);

  const move = (e: Press) => {
    const box = wires.current!.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, d = pull.current;
    if (d.held) {
      const k = 57 / view.current.r;
      d.lng = Math.max(-150, Math.min(150, d.lng - (e.clientX - d.x) * k)); d.lat = Math.max(-45, Math.min(45, d.lat + (e.clientY - d.y) * k));
      d.x = e.clientX; d.y = e.clientY;
      return setNear(null);
    }
    if (!onCity) return;
    const a = axes(view.current);
    const best = CITIES.map((city) => ({ city, ...project(unit(city.lat, city.lng), 1, view.current, a) })).filter((c) => c.z > 0.05)
      .map((c) => ({ ...c, far: Math.hypot(c.x - x, c.y - y) })).sort((p, q) => p.far - q.far)[0];
    setNear(best && best.far < 26 ? { city: best.city, x: best.x, y: best.y } : null);
  };
  const press = (e: Press) => {
    if (near && onCity) return onCity(near.city);
    Object.assign(pull.current, { held: true, x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drop = () => { pull.current.held = false; };

  return (
    <div className={`globe ${mood} ${near ? "on-city" : ""}`} onPointerMove={move} onPointerDown={press} onPointerUp={drop} onPointerCancel={drop} onPointerLeave={() => setNear(null)}>
      <canvas ref={base} /><canvas ref={fire} /><canvas ref={wires} />
      {near && <span className="near" style={{ left: near.x, top: near.y }}>{near.city.name}</span>}
    </div>
  );
}
