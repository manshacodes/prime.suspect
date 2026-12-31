import { useEffect, useRef } from "react";

const CELL = 6, LIFE = 0.7;
/** Things that turn pale under the trail. Everywhere else the trail prints dark dots on the paper. */
const PICTURES = ".photo, .shot", DARK = ".desk, .room";

type Mark = { x: number; y: number; at: number };
type Area = { box: DOMRect; picture: boolean };

/** Moving the pointer leaves a thin line of printer's dots behind it. They shrink away in about a second. */
export function InkTrail() {
  const ink = useRef<HTMLCanvasElement>(null), light = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dark = ink.current!.getContext("2d")!, pale = light.current!.getContext("2d")!;
    let marks: Mark[] = [], areas: Area[] = [], looked = 0, handle = 0, w = 0, h = 0;

    const draw = (now: number) => {
      if (w !== innerWidth || h !== innerHeight) {
        w = innerWidth; h = innerHeight;
        for (const pen of [dark, pale]) { const s = Math.min(2, devicePixelRatio); pen.canvas.width = w * s; pen.canvas.height = h * s; pen.setTransform(s, 0, 0, s, 0, 0); }
      }
      dark.clearRect(0, 0, w, h); pale.clearRect(0, 0, w, h);
      marks = marks.filter((m) => now - m.at < LIFE * 1000);
      if (!marks.length) { handle = 0; return; }
      handle = requestAnimationFrame(draw);
      // The page moves too, so look again now and then where the pictures are.
      if (now - looked > 150) {
        looked = now;
        const find = (what: string, picture: boolean) => [...document.querySelectorAll(what)].map((e) => ({ box: e.getBoundingClientRect(), picture })).filter(({ box }) => box.bottom > 0 && box.top < h && box.width);
        areas = [...find(PICTURES, true), ...find(DARK, false)];
      }

      const reach = Math.max(12, Math.min(17, w * 0.012)), cells = new Map<number, number>(), across = Math.ceil(w / CELL) + 1;
      for (const m of marks) {
        const age = (now - m.at) / 1000 / LIFE, strength = Math.min(1, age * 14) * (1 - age) ** 1.4;
        for (let j = Math.max(0, Math.ceil((m.y - reach) / CELL)); j * CELL < m.y + reach && j * CELL < h; j++) for (let i = Math.max(0, Math.ceil((m.x - reach) / CELL)); i * CELL < m.x + reach && i < across; i++) {
          const far = Math.hypot(i * CELL - m.x, j * CELL - m.y) / reach;
          if (far >= 1) continue;
          const key = j * across + i, much = strength * Math.min(1, (1 - far) * 2.6);
          if (much > (cells.get(key) ?? 0)) cells.set(key, much);
        }
      }
      dark.fillStyle = "#2a262899"; dark.beginPath();
      const dots = new Path2D(), faint = new Path2D();
      for (const [key, much] of cells) {
        const x = (key % across) * CELL, y = Math.floor(key / across) * CELL, r = CELL * 0.36 * Math.sqrt(much);
        if (r < 0.5) continue;
        const area = areas.find(({ box }) => x > box.left && x < box.right && y > box.top && y < box.bottom);
        if (!area) { dark.moveTo(x + r, y); dark.arc(x, y, r, 0, 7); }
        else if (area.picture) { dots.moveTo(x + r, y); dots.arc(x, y, r, 0, 7); }
        else { faint.moveTo(x + r, y); faint.arc(x, y, r, 0, 7); }
      }
      dark.fill();
      // A picture bleaches to white where the trail crosses it, and the dots stay visible in the white.
      for (const { box, picture } of areas) if (picture) {
        pale.save(); pale.beginPath(); pale.rect(box.left, box.top, box.width, box.height); pale.clip();
        for (const m of marks) {
          if (m.x + reach < box.left || m.x - reach > box.right || m.y + reach < box.top || m.y - reach > box.bottom) continue;
          const age = (now - m.at) / 1000 / LIFE, glow = pale.createRadialGradient(m.x, m.y, 0, m.x, m.y, reach);
          const strong = 0.16 * Math.min(1, age * 14) * (1 - age);
          glow.addColorStop(0, `rgb(238 233 222 / ${strong})`); glow.addColorStop(0.62, `rgb(238 233 222 / ${strong * 0.85})`); glow.addColorStop(1, "rgb(238 233 222 / 0)");
          pale.fillStyle = glow; pale.fillRect(m.x - reach, m.y - reach, reach * 2, reach * 2);
        }
        pale.restore();
      }
      pale.fillStyle = "#fffdf6"; pale.fill(dots); pale.fillStyle = "#ebe6da66"; pale.fill(faint);
    };
    const move = (e: PointerEvent) => {
      if ((e.target as Element).closest?.(".newyear")) return; // the city answers the pointer in its own way
      // No dots on words, so everything stays easy to read.
      if ([...(e.target as Element).childNodes ?? []].some((n) => n.nodeType === 3 && n.textContent!.trim())) return;
      const last = marks[marks.length - 1];
      if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6) return;
      marks.push({ x: e.clientX, y: e.clientY, at: performance.now() });
      if (marks.length > 60) marks.shift();
      if (!handle) handle = requestAnimationFrame(draw);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => { cancelAnimationFrame(handle); removeEventListener("pointermove", move); };
  }, []);
  return <><canvas ref={ink} className="ink-trail" aria-hidden /><canvas ref={light} className="ink-trail pale" aria-hidden /></>;
}
