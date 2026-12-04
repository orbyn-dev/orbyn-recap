// The field: one cell per day of the year, drawn on a single canvas.
// Every scene gives the cells new targets and they travel there on springs,
// so the same days become the calendar, the bars, the waffle and the ring.
// The canvas only draws while something moves.

import { MOTION, reduced } from "./anim";

/** How a cell is coloured. Ink and highlight follow the theme; hex is data. */
export type Tone = { ink: number } | { hl: true } | { hex: string } | { ghost: true };

export interface Target {
  x: number; // centre, viewport px
  y: number;
  w: number;
  h: number;
  tone: Tone;
  alpha?: number; // 0..1, default 1
  radius?: number; // px, default from size
  rot?: number; // radians, default 0
  z?: number; // draw order, higher on top
  /** Stay where the cell is and fade out. */
  hold?: boolean;
}

type Rgb = [number, number, number];
type Prop = "x" | "y" | "w" | "h" | "a" | "rad" | "rot";
const PROPS: Prop[] = ["x", "y", "w", "h", "a", "rad", "rot"];

interface Cell {
  // Presented values and velocities.
  v: Record<Prop, number>;
  vel: Record<Prop, number>;
  goal: Record<Prop, number>;
  z: number;
  tone: Tone;
  rgb: Rgb; // presented colour
  from: Rgb;
  toneA: number; // presented tone alpha
  fromToneA: number;
  colorT: number; // 0..1 cross-fade progress
  start: number; // time the cell begins to move
}

interface Palette {
  ink: Rgb;
  hl: Rgb;
  ghostAlpha: number;
}

const STEP = 1 / 120;
const EPS = 0.04;

// Any CSS colour (oklch, hsl, rgba) resolves to bytes by painting one pixel.
const probe = document.createElement("canvas");
probe.width = probe.height = 1;
const probeCtx = probe.getContext("2d", { willReadFrequently: true });

export function cssRgb(value: string, fallback: Rgb = [0, 0, 0]): Rgb {
  if (!probeCtx) return fallback;
  probeCtx.clearRect(0, 0, 1, 1);
  probeCtx.fillStyle = "#000";
  probeCtx.fillStyle = value;
  probeCtx.fillRect(0, 0, 1, 1);
  const d = probeCtx.getImageData(0, 0, 1, 1).data;
  return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
}

function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class Field {
  private ctx: CanvasRenderingContext2D;
  private cells: Cell[] = [];
  private order: Cell[] = [];
  private dpr = 1;
  private w = 0;
  private h = 0;
  private palette: Palette = { ink: [0, 0, 0], hl: [255, 102, 0], ghostAlpha: 0.08 };
  private raf = 0;
  private last = 0;
  private acc = 0;
  private seeded = false;
  private shimmerOn = false;
  private shimmerStart = 0;
  private shimmerX: [number, number] = [0, 1];

  constructor(
    private canvas: HTMLCanvasElement,
    count: number,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is unavailable");
    this.ctx = ctx;
    this.readPalette();
    this.resize();
    for (let i = 0; i < count; i++) this.cells.push(this.blank());
    this.order = [...this.cells];
    window.addEventListener("resize", () => this.resize());
  }

  get size(): number {
    return this.cells.length;
  }

  private blank(): Cell {
    const zero = { x: 0, y: 0, w: 0, h: 0, a: 0, rad: 0, rot: 0 };
    return {
      v: { ...zero },
      vel: { ...zero },
      goal: { ...zero },
      z: 0,
      tone: { ghost: true },
      rgb: [...this.palette.ink],
      from: [...this.palette.ink],
      toneA: 0,
      fromToneA: 0,
      colorT: 1,
      start: 0,
    };
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.kick();
  }

  /** Re-reads theme colours; call after the theme changes. Cells recolour in place. */
  readPalette() {
    const css = getComputedStyle(document.documentElement);
    this.palette = {
      ink: cssRgb(css.getPropertyValue("--cell-ink").trim() || "#000"),
      hl: cssRgb(css.getPropertyValue("--hl").trim() || "#f60"),
      ghostAlpha: Number(css.getPropertyValue("--cell-ghost-alpha")) || 0.08,
    };
    for (const c of this.cells) {
      c.rgb = c.from = this.rgbOf(c.tone);
      c.toneA = this.alphaOf(c.tone);
      c.colorT = 1;
    }
    this.kick();
  }

  private rgbOf(tone: Tone): Rgb {
    if ("hex" in tone) return hexRgb(tone.hex);
    if ("hl" in tone) return this.palette.hl;
    return this.palette.ink;
  }

  private alphaOf(tone: Tone): number {
    if ("ghost" in tone) return this.palette.ghostAlpha;
    if ("ink" in tone) return tone.ink;
    return 1;
  }

  /**
   * Sends every cell to a new target. Each cell leaves after rank × spread; rank is
   * its day order by default. A cell with no target shrinks away.
   */
  to(targets: Target[], opts: { spread?: number; rank?: (i: number) => number } = {}) {
    const now = performance.now();
    const snap = reduced();
    const spread = snap ? 0 : (opts.spread ?? MOTION.spread.default);
    const n = this.cells.length;
    this.cells.forEach((c, i) => {
      const t = targets[i];
      if (!t) {
        c.goal = { ...c.goal, w: 0, h: 0, a: 0, rad: 0 };
      } else if (t.hold) {
        c.goal = { ...c.goal, a: 0 };
        c.from = [...c.rgb];
      } else {
        const radius = t.radius ?? Math.min(t.w, t.h) * 0.24;
        if (!this.seeded) {
          // The first scene grows in place instead of flying in from nowhere.
          c.v = { x: t.x, y: t.y, w: 0, h: 0, a: 0, rad: 0, rot: t.rot ?? 0 };
        }
        c.goal = { x: t.x, y: t.y, w: t.w, h: t.h, a: t.alpha ?? 1, rad: radius, rot: t.rot ?? 0 };
        c.from = [...c.rgb];
        c.fromToneA = c.toneA;
        c.tone = t.tone;
        c.colorT = 0;
        c.z = t.z ?? 0;
      }
      const rank = opts.rank ? opts.rank(i) : i / Math.max(1, n - 1);
      c.start = now + rank * spread;
      if (snap) this.snapCell(c);
    });
    this.seeded = true;
    this.order = [...this.cells].sort((a, b) => a.z - b.z);
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of targets) {
      if (!t || t.hold) continue;
      lo = Math.min(lo, t.x);
      hi = Math.max(hi, t.x);
    }
    if (hi > lo) this.shimmerX = [lo, hi];
    this.kick();
  }

  private snapCell(c: Cell) {
    c.v = { ...c.goal };
    c.vel = { x: 0, y: 0, w: 0, h: 0, a: 0, rad: 0, rot: 0 };
    c.rgb = this.rgbOf(c.tone);
    c.toneA = this.alphaOf(c.tone);
    c.colorT = 1;
  }

  /** A band of light across the cells, every MOTION.shimmerMs. For idle screens only. */
  shimmer(on: boolean) {
    this.shimmerOn = on && !reduced();
    this.shimmerStart = performance.now();
    this.kick();
  }

  private kick() {
    if (!this.raf) {
      this.last = 0;
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  private frame(now: number) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    const moving = this.draw(now, dt);
    if (moving || this.shimmerOn) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** Advances the springs and paints once. Returns true while anything is still moving. */
  private draw(now: number, dt: number): boolean {
    const { ctx } = this;
    const { stiffness, damping } = MOTION.spring;
    let moving = false;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      steps++;
    }
    ctx.clearRect(0, 0, this.w, this.h);
    const [sx0, sx1] = this.shimmerX;
    const phase = ((now - this.shimmerStart) / MOTION.shimmerMs) % 1;
    const band = -0.2 + phase * 1.4;

    for (const c of this.order) {
      if (now < c.start) {
        moving = true;
      } else {
        for (let s = 0; s < steps; s++) {
          for (const p of PROPS) {
            c.vel[p] += (-stiffness * (c.v[p] - c.goal[p]) - damping * c.vel[p]) * STEP;
            c.v[p] += c.vel[p] * STEP;
          }
        }
        for (const p of PROPS) {
          if (Math.abs(c.v[p] - c.goal[p]) > EPS * (p === "rot" || p === "a" ? 0.05 : 1) || Math.abs(c.vel[p]) > EPS) moving = true;
          else {
            c.v[p] = c.goal[p];
            c.vel[p] = 0;
          }
        }
        if (c.colorT < 1) {
          c.colorT = Math.min(1, c.colorT + dt / (MOTION.colorMs / 1000));
          const to = this.rgbOf(c.tone);
          c.rgb = [0, 1, 2].map((k) => c.from[k]! + (to[k]! - c.from[k]!) * c.colorT) as Rgb;
          c.toneA = c.fromToneA + (this.alphaOf(c.tone) - c.fromToneA) * c.colorT;
          moving = true;
        }
      }

      const { x, y, w, h, a, rad, rot } = c.v;
      let alpha = Math.max(0, Math.min(1, a)) * c.toneA;
      if (this.shimmerOn && w > 0.2) {
        const nx = (x - sx0) / Math.max(1, sx1 - sx0);
        const lift = Math.max(0, 1 - Math.abs(nx - band) / 0.14);
        alpha = Math.min(1, alpha + lift * lift * (1 - alpha) * 0.9);
      }
      if (alpha < 0.004 || w < 0.2 || h < 0.2) continue;
      ctx.fillStyle = `rgba(${c.rgb[0] | 0},${c.rgb[1] | 0},${c.rgb[2] | 0},${alpha.toFixed(3)})`;
      const cw = Math.max(0, w);
      const ch = Math.max(0, h);
      const r = Math.max(0, Math.min(rad, cw / 2, ch / 2));
      ctx.beginPath();
      if (Math.abs(rot) > 0.001) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.roundRect(-cw / 2, -ch / 2, cw, ch, r);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.roundRect(x - cw / 2, y - ch / 2, cw, ch, r);
        ctx.fill();
      }
    }
    return moving;
  }
}
