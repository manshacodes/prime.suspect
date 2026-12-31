import { useEffect, useRef } from "react";

const SIZE = 190, GAP = 9;

/** A patch of printer's dots that trails the pointer. Whatever is under the dots changes colour. */
export function Cursor() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current!, pen = canvas.getContext("2d")!, scale = Math.min(2, devicePixelRatio);
    canvas.width = canvas.height = SIZE * scale;
    let handle = 0, before = 0, x = 0, y = 0, tx = 0, ty = 0, heat = 0, tight = 0, over = false, inside = false, shown = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - before) / 1000); before = now;
      const [ox, oy] = [x, y], follow = 1 - Math.exp(-dt * 11);
      x += (tx - x) * follow; y += (ty - y) * follow;
      const speed = Math.hypot(x - ox, y - oy) / Math.max(dt, 0.001);
      heat += (Math.min(1, speed / 700) - heat) * (1 - Math.exp(-dt * 5));
      tight += ((over ? 1 : 0) - tight) * (1 - Math.exp(-dt * 12));
      shown += ((inside ? 1 : 0) - shown) * (1 - Math.exp(-dt * 8));
      canvas.style.transform = `translate(${x - SIZE / 2}px, ${y - SIZE / 2}px)`;
      pen.setTransform(scale, 0, 0, scale, 0, 0); pen.clearRect(0, 0, SIZE, SIZE);
      pen.fillStyle = getComputedStyle(canvas).color;
      // Big and heavy while moving, a light scatter at rest, a small solid patch over anything you can press.
      const reach = (SIZE / 2) * (0.62 + heat * 0.34 - tight * 0.36);
      // The dots stay on the page's own grid, like ink, and only their size follows the pointer.
      const gx = ((SIZE / 2 - x) % GAP + GAP) % GAP, gy = ((SIZE / 2 - y) % GAP + GAP) % GAP;
      pen.beginPath();
      for (let j = gy; j < SIZE; j += GAP) for (let i = gx; i < SIZE; i += GAP) {
        const far = Math.hypot(i - SIZE / 2, j - SIZE / 2) / reach;
        if (far >= 1) continue;
        const r = Math.min(1, (1 - far) * 2.4) * (1.7 + heat * 2.6 + tight * 3.6) * shown;
        if (r > 0.3) { pen.moveTo(i + r, j); pen.arc(i, j, r, 0, 7); }
      }
      pen.fill();
      const busy = Math.hypot(tx - x, ty - y) > 0.3 || heat > 0.01 || Math.abs(tight - (over ? 1 : 0)) > 0.01 || Math.abs(shown - (inside ? 1 : 0)) > 0.01;
      handle = busy ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => { if (!handle) { before = performance.now(); handle = requestAnimationFrame(draw); } };
    const move = (e: PointerEvent) => {
      tx = e.clientX; ty = e.clientY;
      if (!inside && shown < 0.05) { x = tx; y = ty; }
      inside = !(e.target as Element).closest?.(".globe.party"); // there the globe draws its own dots
      over = !!(e.target as Element).closest?.("a, button, label, summary, select, input");
      wake();
    };
    const leave = () => { inside = false; wake(); };
    addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(handle); removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", leave); };
  }, []);
  return <canvas ref={ref} className="dots" aria-hidden />;
}
