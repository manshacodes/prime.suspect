/* String that hangs, swings and can be cut. Points joined by short stiff links (Verlet). */
type Point = { x: number; y: number; px: number; py: number };
export type Spot = { x: number; y: number };

const POINTS = 13;
const GRAVITY = 2600;

export class Cord {
  points: Point[];
  link = 0;
  cutAt = -1;
  private grown = 0;

  constructor(from: Spot, to: Spot, instant: boolean) {
    this.points = Array.from({ length: POINTS }, (_, i) => {
      const k = instant ? i / (POINTS - 1) : 0;
      const x = from.x + (to.x - from.x) * k;
      const y = from.y + (to.y - from.y) * k;
      return { x, y, px: x, py: y };
    });
    if (instant) this.grown = 1;
  }

  cut() {
    if (this.cutAt >= 0) return;
    this.cutAt = Math.floor(POINTS / 2);
    // The tension lets go: one half springs back, the other falls off the board.
    this.points.forEach((p, i) => { p.px += (i < this.cutAt ? 9 : -9) * Math.random(); p.py += 7 * Math.random(); });
  }

  nudge(force: number) {
    for (const p of this.points) { p.px += (Math.random() - 0.5) * force; p.py += (Math.random() - 0.5) * force; }
  }

  step(dt: number, from: Spot, to: Spot) {
    this.grown = Math.min(1, this.grown + dt / 0.38);
    const reach = 1 - (1 - this.grown) ** 3;
    const end = { x: from.x + (to.x - from.x) * reach, y: from.y + (to.y - from.y) * reach };
    if (this.cutAt < 0) this.link = (Math.hypot(end.x - from.x, end.y - from.y) * 1.025 + 6) / (POINTS - 1);
    const last = POINTS - 1;
    for (const p of this.points) {
      const vx = (p.x - p.px) * 0.965;
      const vy = (p.y - p.py) * 0.965;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + GRAVITY * dt * dt;
      if (p.y > 9000) { p.y = 9000; p.py = 9000; }
    }
    const link = this.cutAt < 0 ? this.link : Math.min(16, this.link * 0.42);
    for (let round = 0; round < 14; round++) {
      Object.assign(this.points[0], from);
      if (this.cutAt < 0) Object.assign(this.points[last], end);
      for (let i = 0; i < last; i++) {
        if (i + 1 === this.cutAt) continue;
        const a = this.points[i], b = this.points[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d <= link) continue;
        const pull = (d - link) / d / 2;
        a.x += dx * pull; a.y += dy * pull; b.x -= dx * pull; b.y -= dy * pull;
      }
    }
    Object.assign(this.points[0], from);
    if (this.cutAt < 0) Object.assign(this.points[last], end);
  }

  path(): string {
    const halves = this.cutAt < 0 ? [this.points] : [this.points.slice(0, this.cutAt), this.points.slice(this.cutAt)];
    return halves.map((run) => {
      let d = `M${run[0].x.toFixed(1)} ${run[0].y.toFixed(1)}`;
      for (let i = 1; i < run.length - 1; i++) {
        const a = run[i], b = run[i + 1];
        d += `Q${a.x.toFixed(1)} ${a.y.toFixed(1)} ${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}`;
      }
      const z = run[run.length - 1];
      return `${d}L${z.x.toFixed(1)} ${z.y.toFixed(1)}`;
    }).join("");
  }
}
