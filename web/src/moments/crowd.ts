/* People seen from above. They walk in single file, and stop as the hands of the clock.
   Each person was rendered once standing and in eight steps of a stride (people.webp). Lengths are in metres. */
import people from "./art/people.webp";

const CELL = { w: 193, h: 243, x: 153, y: 36, perMetre: 42, steps: 8, looks: 6 };
const DEG = Math.PI / 180;
/** When everybody stops, in seconds. The last word of the headline lands on the same beat. */
export const STOP = 3;

type Person = { x: number; y: number; dx: number; dy: number; from: number; speed: number; look: number; size: number; px: number; py: number; stride: number };

let seed = 5;
const R = (a: number, b: number) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Angles of the two hands, from a clock text such as "11:50". Anything else is midnight. */
export function handsOf(clock?: string) {
  const [h, m] = /^\d+:\d+$/.test(clock ?? "") ? clock!.split(":").map(Number) : [12, 0];
  return { minute: m * 6, hour: ((h % 12) + m / 60) * 30 };
}

/** Fills the canvas with the crowd. "place" says where the clock is, in pixels. */
export function crowd(canvas: HTMLCanvasElement, clock: string | undefined, place: () => { x: number; y: number; perMetre: number }, still: boolean) {
  seed = 5;
  const pen = canvas.getContext("2d")!, sheet = new Image(), all: Person[] = [];
  const mouse = { x: -1e4, y: -1e4 };
  let start = 0, frame = 0, last = 0, wanted = 0, came = 0, nextAt = STOP + 0.7;

  const file = (angle: number, from: number, to: number, gap: number) => {
    const a = angle * DEG;
    for (let r = from; r < to; r += gap) all.push({ x: r * Math.sin(a) + R(-0.16, 0.16), y: -r * Math.cos(a) + R(-0.16, 0.16), dx: Math.sin(a), dy: -Math.cos(a), from: 0, speed: 6.4, look: all.length % CELL.looks, size: R(0.95, 1.06), px: 0, py: 0, stride: R(0, 1) });
  };
  const hands = handsOf(clock);
  file(hands.hour, 3.6, 13.6, 1.55); file(hands.minute, 3.4, 21, 1.42);
  all.push({ x: 0, y: 0, dx: 0.5, dy: -0.86, from: 0, speed: 6.4, look: 2, size: 1.3, px: 0, py: 0, stride: 0 });

  /** One more person who comes too late, and stops somewhere around the clock. */
  const late = (t: number) => {
    const a = ([68, 20, 108, 40, 131, 84, 155, 8, 57, 120][came % 10] + R(-7, 7)) * DEG, r = 8.5 + ((came * 7) % 17) + R(-1, 1);
    all.push({ x: r * Math.sin(a), y: -r * Math.cos(a), dx: Math.sin(a), dy: -Math.cos(a), from: t + 24 / 4.2 - STOP, speed: 4.2, look: Math.floor(R(0, CELL.looks)), size: R(0.95, 1.06), px: 0, py: 0, stride: R(0, 1) });
    came++;
  };

  const draw = (now: number) => {
    frame = still ? 0 : requestAnimationFrame(draw);
    start ||= now;
    const t = still ? 99 : (now - start) / 1000, dt = Math.min(0.05, (now - last) / 1000 || 0.016), spot = place(), k = spot.perMetre, dpr = Math.min(2, devicePixelRatio);
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, w, h);
    if (t > nextAt && came < Math.min(wanted, 16)) { late(t); nextAt = t + 1.1; }
    for (const p of [...all].sort((a, b) => a.y - b.y)) {
      const left = Math.max(0, STOP + p.from - t) * p.speed;
      // They make a little room for the pointer.
      const x = p.x + p.dx * left, y = p.y + p.dy * left, mx = x - (mouse.x - spot.x) / k, my = y - (mouse.y - spot.y) / k, near = Math.hypot(mx, my) || 1, push = Math.max(0, 3.6 - near) * 0.62;
      const tx = (mx / near) * push, ty = (my / near) * push, ox = p.px, oy = p.py;
      p.px += (tx - p.px) * Math.min(1, dt * 7); p.py += (ty - p.py) * Math.min(1, dt * 7);
      const pace = left ? p.speed : Math.hypot(p.px - ox, p.py - oy) / dt;
      p.stride += (pace * dt) / 2.7;
      const step = pace > 0.5 ? 1 + (Math.floor(p.stride * CELL.steps) % CELL.steps) : 0, s = (k / CELL.perMetre) * p.size;
      pen.drawImage(sheet, step * CELL.w, p.look * CELL.h, CELL.w, CELL.h, spot.x + (x + p.px) * k - CELL.x * s, spot.y + (y + p.py) * k - CELL.y * s, CELL.w * s, CELL.h * s);
    }
  };
  const moved = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; };
  const redraw = () => { if (still) draw(0); };
  sheet.onload = () => { if (still) { for (let i = 0; i < Math.min(wanted, 16); i++) late(0); draw(0); } else frame = requestAnimationFrame(draw); };
  sheet.src = people;
  addEventListener("pointermove", moved, { passive: true }); addEventListener("resize", redraw);
  return {
    waiting(n: number) { wanted = n; },
    stop() { cancelAnimationFrame(frame); sheet.onload = null; removeEventListener("pointermove", moved); removeEventListener("resize", redraw); },
  };
}
