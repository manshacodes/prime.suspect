import { useEffect, useRef, useState } from "react";

const remembered = () => { try { return localStorage.getItem("snow"); } catch { return null; } };

/** Snow over every page. The button turns it off, for example when a shared screen gets slow. */
export function Snow() {
  const [on, setOn] = useState(() => (remembered() ?? (matchMedia("(prefers-reduced-motion: reduce)").matches ? "off" : "on")) === "on");
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    try { localStorage.setItem("snow", on ? "on" : "off"); } catch { /* The choice is not kept in a private window. */ }
    if (!on) return;
    const canvas = ref.current!, pen = canvas.getContext("2d")!;
    // Two flakes with six arms, white and red, each drawn once and then stamped at every size.
    const [white, red] = ["#fff", "#e30613"].map((colour) => {
      const flake = document.createElement("canvas");
      flake.width = flake.height = 48;
      const f = flake.getContext("2d")!;
      f.translate(24, 24); f.strokeStyle = colour; f.lineWidth = 5; f.lineCap = "round";
      for (let arm = 0; arm < 6; arm++) {
        f.beginPath(); f.moveTo(0, 0); f.lineTo(0, -20); f.moveTo(-6, -17); f.lineTo(0, -11); f.lineTo(6, -17); f.stroke();
        f.rotate(Math.PI / 3);
      }
      return flake;
    });

    const flakes = Array.from({ length: 90 }, () => {
      const near = Math.random() ** 1.6; // most flakes are small and far away
      return { x: Math.random(), y: Math.random(), near, turn: Math.random() * 7, art: Math.random() < 0.09 ? red : white };
    });
    let handle = 0, before = performance.now();
    const draw = (t: number) => {
      handle = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (t - before) / 1000);
      before = t;
      const w = innerWidth, h = innerHeight;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, w, h);
      const wind = Math.sin(t / 5200) * 16 + 9;
      for (const s of flakes.slice(0, w < 700 ? 40 : 90)) {
        s.turn += dt;
        s.y += ((26 + s.near * 74) * dt) / h;
        s.x += ((wind * (0.5 + s.near) + Math.sin(s.turn * 1.3) * 11) * dt) / w;
        if (s.y > 1.03) { s.y = -0.03; s.x = Math.random(); }
        s.x = (s.x + 1) % 1;
        const size = 3 + s.near * 9;
        pen.globalAlpha = 0.45 + s.near * 0.4;
        pen.setTransform(1, 0, 0, 1, s.x * w, s.y * h);
        pen.rotate(s.turn * 0.4);
        pen.drawImage(s.art, -size / 2, -size / 2, size, size);
      }
    };
    handle = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(handle);
  }, [on]);

  return (
    <>
      <button type="button" className="snow-switch" aria-pressed={on} onClick={() => setOn(!on)}>Snow {on ? "on" : "off"}</button>
      {on && <canvas ref={ref} className="snow" aria-hidden />}
    </>
  );
}
