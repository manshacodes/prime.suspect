import { useEffect, useRef } from "react";

type Spark = { x: number; y: number; vx: number; vy: number; life: number; hue: number };

export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current!;
    const pen = canvas.getContext("2d")!;
    let sparks: Spark[] = [];
    let frame = 0;
    let handle = 0;
    const draw = () => {
      if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
        canvas.width = innerWidth;
        canvas.height = innerHeight;
      }
      if (frame++ % 45 === 0) {
        const x = innerWidth * (0.15 + Math.random() * 0.7);
        const y = innerHeight * (0.15 + Math.random() * 0.4);
        const hue = Math.random() * 360;
        for (let i = 0; i < 90; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = Math.random() * 5;
          sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, hue });
        }
      }
      pen.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.985;
        s.vy = s.vy * 0.985 + 0.04;
        s.life -= 0.012;
        pen.fillStyle = `hsl(${s.hue} 90% 55% / ${Math.max(0, s.life)})`;
        pen.fillRect(s.x, s.y, 5, 5);
      }
      sparks = sparks.filter((s) => s.life > 0);
      handle = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(handle);
  }, []);
  return <canvas ref={ref} className="fireworks" aria-hidden />;
}
