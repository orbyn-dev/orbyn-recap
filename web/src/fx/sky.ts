// The living background: stars on slow elliptical orbits around a moving
// centre, a soft nebula tinted by the current scene, and bursts on demand.

import { reduced } from "../anim";

interface Star {
  r: number; // orbit radius, 0..1 of the diagonal
  a: number; // angle
  speed: number;
  size: number;
  tw: number; // twinkle phase
  depth: number; // parallax 0.2..1
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  hue: string;
}

export class Sky {
  private ctx: CanvasRenderingContext2D;
  private stars: Star[] = [];
  private sparks: Spark[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private tint = { from: [184, 166, 255], to: [184, 166, 255], t: 1 };
  private warp = 0;
  private warpTarget = 0;
  private last = performance.now();

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("pointermove", (e) => {
      this.pointer.tx = e.clientX / this.w - 0.5;
      this.pointer.ty = e.clientY / this.h - 0.5;
    });
    const count = Math.min(420, Math.round((this.w * this.h) / 4200));
    for (let i = 0; i < count; i++) {
      this.stars.push({
        r: Math.sqrt(Math.random()) * 0.75,
        a: Math.random() * Math.PI * 2,
        speed: (0.004 + Math.random() * 0.012) * (Math.random() < 0.5 ? 1 : 0.6),
        size: Math.random() < 0.08 ? 1.6 + Math.random() : 0.4 + Math.random() * 0.9,
        tw: Math.random() * Math.PI * 2,
        depth: 0.2 + Math.random() * 0.8,
      });
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** Tints the nebula toward a scene's accent, as "#rrggbb". */
  setTint(hex: string) {
    const n = parseInt(hex.slice(1), 16);
    const current = this.currentTint();
    this.tint = { from: current, to: [(n >> 16) & 255, (n >> 8) & 255, n & 255], t: 0 };
  }

  /** Stars stretch into streaks for a moment, like a jump between scenes. */
  jump(strength = 1) {
    if (reduced()) return;
    this.warpTarget = strength;
    setTimeout(() => (this.warpTarget = 0), 380);
  }

  burst(x: number, y: number, colors: string[], count = 90) {
    if (reduced()) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1.5 + Math.random() * 6;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1,
        hue: colors[i % colors.length] ?? "#fff",
      });
    }
  }

  private currentTint(): number[] {
    const { from, to, t } = this.tint;
    const e = 1 - Math.pow(1 - t, 3);
    return from.map((f, i) => f + ((to[i] ?? f) - f) * e);
  }

  private frame(now: number) {
    const dt = Math.min(64, now - this.last) / 16.67;
    this.last = now;
    const still = reduced();
    const { ctx, w, h } = this;
    const dark = !document.documentElement.classList.contains("light");

    this.pointer.x += (this.pointer.tx - this.pointer.x) * 0.04 * dt;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * 0.04 * dt;
    this.tint.t = Math.min(1, this.tint.t + 0.012 * dt);
    this.warp += (this.warpTarget - this.warp) * 0.12 * dt;

    ctx.clearRect(0, 0, w, h);

    // Nebula: two soft blobs drifting on slow sine paths.
    const [r, g, b] = this.currentTint().map(Math.round);
    const tt = now / 9000;
    const blobs = [
      [0.3 + Math.sin(tt) * 0.08, 0.35 + Math.cos(tt * 0.8) * 0.06, 0.55],
      [0.72 + Math.cos(tt * 0.7) * 0.07, 0.7 + Math.sin(tt * 1.1) * 0.05, 0.45],
    ] as const;
    for (const [bx, by, br] of blobs) {
      const rad = Math.max(w, h) * br;
      const grad = ctx.createRadialGradient(bx * w, by * h, 0, bx * w, by * h, rad);
      grad.addColorStop(0, `rgba(${r},${g},${b},${dark ? 0.16 : 0.2})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Stars orbit a centre that leans away from the pointer.
    const cx = w / 2 - this.pointer.x * 40;
    const cy = h * 0.55 - this.pointer.y * 30;
    const diag = Math.hypot(w, h);
    const starColor = dark ? "255,255,255" : "40,36,70";
    for (const s of this.stars) {
      if (!still) s.a += s.speed * 0.01 * dt * (1 + this.warp * 30);
      s.tw += 0.03 * dt;
      const px = this.pointer.x * 30 * s.depth;
      const py = this.pointer.y * 30 * s.depth;
      const x = cx + Math.cos(s.a) * s.r * diag * 0.9 + px;
      const y = cy + Math.sin(s.a) * s.r * diag * 0.45 + py;
      if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
      const alpha = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.tw))) * s.depth;
      if (this.warp > 0.02) {
        const len = this.warp * 60 * s.depth;
        const tx = -Math.sin(s.a) * len;
        const ty = Math.cos(s.a) * len * 0.5;
        ctx.strokeStyle = `rgba(${starColor},${alpha})`;
        ctx.lineWidth = s.size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - tx, y - ty);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${starColor},${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sparks: drag and gravity, fading out.
    this.sparks = this.sparks.filter((p) => p.life > 0);
    for (const p of this.sparks) {
      p.vx *= Math.pow(0.95, dt);
      p.vy = p.vy * Math.pow(0.95, dt) + 0.05 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= 0.012 * dt;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.hue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1 + p.life * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    requestAnimationFrame((t) => this.frame(t));
  }
}
