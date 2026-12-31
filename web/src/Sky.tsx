import { useEffect, useRef } from "react";

type Bit = { x: number; y: number; vx: number; vy: number; life: number; fade: number; hue: number; size: number; boom?: boolean };

/** Dust drifting in the light before midnight, fireworks after it. */
export function Sky({ party }: { party: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current!;
    const pen = canvas.getContext("2d")!;
    const any = (a: number, b: number) => a + Math.random() * (b - a);
    let w = 0, h = 0, wait = 0, handle = 0, before = performance.now();
    let bits: Bit[] = [];

    const burst = (x: number, y: number) => {
      const hue = any(0, 360), power = any(0.45, 0.95) * h;
      for (let i = 0; i < 170; i++) {
        const turn = any(0, Math.PI * 2);
        const speed = power * Math.sqrt(any(0.08, 1));
        bits.push({ x, y, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed, life: 1, fade: any(0.42, 0.8), hue: hue + any(-16, 16) + (i % 5 ? 0 : 45), size: any(1.4, 3.2) });
      }
      const glow = pen.createRadialGradient(x, y, 0, x, y, h * 0.5);
      glow.addColorStop(0, `hsl(${hue} 100% 85% / 0.55)`);
      glow.addColorStop(1, "transparent");
      pen.fillStyle = glow;
      pen.fillRect(0, 0, w, h);
    };

    const draw = (time: number) => {
      const dt = Math.min(0.04, (time - before) / 1000);
      before = time;
      if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
        w = canvas.width = canvas.clientWidth;
        h = canvas.height = canvas.clientHeight;
        bits = party ? [] : Array.from({ length: 70 }, () => ({ x: any(0, w), y: any(0, h), vx: any(-9, 9), vy: any(-14, -3), life: any(0, 6), fade: 0, hue: 45, size: any(0.7, 2.3) }));
      }
      if (!party) {
        pen.clearRect(0, 0, w, h);
        for (const b of bits) {
          b.life += dt;
          b.x = (b.x + (b.vx + Math.sin(b.life) * 8) * dt + w) % w;
          b.y = (b.y + b.vy * dt + h) % h;
          // Dust only shows where the light from the clock falls.
          const lit = Math.max(0, 1 - Math.abs(b.x - w / 2) / (w * 0.34));
          pen.fillStyle = `hsl(45 60% 92% / ${lit * (0.35 + 0.3 * Math.sin(b.life * 1.7))})`;
          pen.beginPath(); pen.arc(b.x, b.y, b.size, 0, 7); pen.fill();
        }
      } else {
        // Rubbing out a little each frame leaves the trails behind.
        pen.globalCompositeOperation = "destination-out";
        pen.fillStyle = `rgb(0 0 0 / ${1 - 0.02 ** dt})`;
        pen.fillRect(0, 0, w, h);
        pen.globalCompositeOperation = "lighter";
        wait -= dt;
        if (wait < 0) {
          wait = any(0.2, 0.6);
          bits.push({ x: any(w * 0.12, w * 0.88), y: h, vx: any(-40, 40), vy: -any(0.95, 1.35) * h, life: 1, fade: 1.25, hue: 42, size: 2.4, boom: true });
        }
        for (const b of bits) {
          const px = b.x, py = b.y;
          const drag = b.boom ? 0.25 : 0.16;
          b.vx *= drag ** dt; b.vy = b.vy * drag ** dt + (b.boom ? 0 : 130 * dt);
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.life -= b.fade * dt;
          pen.strokeStyle = `hsl(${b.hue} 100% ${45 + b.life * 40}% / ${Math.max(0, b.life)})`;
          pen.lineWidth = b.size;
          pen.beginPath(); pen.moveTo(px, py); pen.lineTo(b.x, b.y); pen.stroke();
        }
        for (const b of bits.filter((b) => b.boom && b.life <= 0)) burst(b.x, b.y);
        bits = bits.filter((b) => b.life > 0);
      }
      handle = requestAnimationFrame(draw);
    };
    handle = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(handle); canvas.width = 0; };
  }, [party]);
  return <canvas ref={ref} className="sky" aria-hidden />;
}
