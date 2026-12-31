import { useEffect, useRef } from "react";

type Dot = { x: number; y: number; tx: number; ty: number; vx: number; vy: number; hot: number };

/** Numbers made of sparks. When a digit changes, its sparks fly off and settle into the next one. */
export function Countdown({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(text);
  live.current = text;

  useEffect(() => {
    const canvas = ref.current!, pen = canvas.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let handle = 0, w = 0, h = 0, shown = "", before = performance.now(), ready = false, scale = 1;
    let glyphs: Dot[][] = [];
    document.fonts.load('400 100px "Limelight"').then(() => { ready = true; shown = ""; });

    /** Picks points that are evenly spread over a letter. */
    const shape = (letter: string, x: number, size: number): [number, number][] => {
      const c = document.createElement("canvas"); c.width = size; c.height = size * 1.2;
      const p = c.getContext("2d", { willReadFrequently: true })!;
      p.font = `400 ${size}px Limelight, serif`; p.textAlign = "center"; p.textBaseline = "middle"; p.fillText(letter, size / 2, size * 0.62);
      const data = p.getImageData(0, 0, c.width, c.height).data, step = Math.max(3, size / 44), out: [number, number][] = [];
      for (let j = 0; j < c.height; j += step) for (let i = 0; i < c.width; i += step) if (data[(Math.floor(j) * c.width + Math.floor(i)) * 4 + 3] > 120) out.push([x + i - size / 2 + (Math.random() - 0.5) * step * 1.5, j + (h - size * 1.2) / 2 + (Math.random() - 0.5) * step * 1.5]);
      return out.sort(() => Math.random() - 0.5);
    };

    // The sparks scatter away from the pointer and come back.
    let px = -999, py = -999;
    const touch = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); px = e.clientX - b.left; py = e.clientY - b.top; };
    addEventListener("pointermove", touch, { passive: true });

    const draw = (now: number) => {
      handle = requestAnimationFrame(draw);
      const dt = Math.min(0.04, (now - before) / 1000); before = now;
      if (w !== canvas.clientWidth || h !== canvas.clientHeight) { w = canvas.clientWidth; h = canvas.clientHeight; scale = Math.min(2, devicePixelRatio); canvas.width = w * scale; canvas.height = h * scale; shown = ""; glyphs = []; }
      if (ready && shown !== live.current) {
        const next = live.current, size = Math.min(h * 0.92, (w / (next.length * 0.66)));
        const widths = [...next].map((c) => (c === ":" ? 0.36 : 0.66) * size), total = widths.reduce((a, b) => a + b, 0);
        let x = (w - total) / 2;
        glyphs = [...next].map((c, i) => {
          const mid = x + widths[i] / 2; x += widths[i];
          const old = glyphs[i];
          if (old && shown[i] === c && shown.length === next.length) return old;
          return shape(c, mid, Math.ceil(size)).map(([tx, ty], n) => {
            const from = old?.[n % old.length];
            const turn = Math.random() * 6.283, kick = from ? 90 + Math.random() * 240 : 0;
            return { x: from?.x ?? tx + (Math.random() - 0.5) * w * 0.5, y: from?.y ?? ty - Math.random() * h, tx, ty, vx: Math.cos(turn) * kick, vy: Math.sin(turn) * kick, hot: 1 };
          });
        });
        shown = next;
      }
      pen.setTransform(scale, 0, 0, scale, 0, 0); pen.clearRect(0, 0, w, h);
      pen.globalCompositeOperation = "lighter";
      const r = Math.max(1.5, h / 78);
      for (const g of glyphs) for (const d of g) {
        if (still) { d.x = d.tx; d.y = d.ty; d.hot = 0; }
        else {
          d.vx += ((d.tx - d.x) * 95 - d.vx * 13) * dt; d.vy += ((d.ty - d.y) * 95 - d.vy * 13) * dt;
          const ax = d.x - px, ay = d.y - py, off = Math.hypot(ax, ay) || 1, room = h * 0.3;
          if (off < room) { const push = (1 - off / room) * 9000 * dt; d.vx += (ax / off) * push; d.vy += (ay / off) * push; d.hot = Math.max(d.hot, 0.3); }
          d.x += d.vx * dt; d.y += d.vy * dt; d.hot *= 0.12 ** dt;
        }
        const wink = 0.35 + Math.random() ** 3 * 0.65;
        pen.globalAlpha = 0.06; pen.fillStyle = "#ff7a2c"; pen.beginPath(); pen.arc(d.x, d.y, r * 4, 0, 7); pen.fill();
        pen.globalAlpha = wink; pen.fillStyle = d.hot > 0.35 ? "#ffffff" : d.ty < h * 0.5 ? "#ffdca0" : "#ffa94d"; pen.beginPath(); pen.arc(d.x, d.y, r * (0.56 + wink * 0.3 + d.hot * 0.5), 0, 7); pen.fill();
      }
    };
    handle = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(handle); removeEventListener("pointermove", touch); };
  }, []);
  return <canvas ref={ref} className="sparks" aria-hidden />;
}
