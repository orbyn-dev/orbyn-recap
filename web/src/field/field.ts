// field/ owns the canvases of day cells and where each day goes: the field, the ambient grid and every layout.
// The field: one cell per day of the year, drawn on a single canvas.
// Every scene gives the cells new targets and they travel there on springs,
// so the same days become the calendar, the bars, the waffle and the sorted year.
// The canvas only draws while something moves.

import { MOTION, reduced } from "../ui/anim";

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
  /** Corner radius of the top edge only, for the top segment of a bar. Applied at once. */
  top?: number;
  /** Draw the cell as a column in the field's 3D view; x, y, w and h are ignored once it has risen. */
  depth?: Depth;
}

/** A day as a column on the ground plane, in world pixels around the grid's centre. */
export interface Depth {
  gx: number;
  gy: number;
  /** Footprint side. */
  s: number;
  /** Column height. */
  ht: number;
  /** Screen position of the world origin. */
  cx: number;
  cy: number;
  /** Where the origin sits for a given view, so the drawn year stays centred as it turns. */
  place?(view: View): { cx: number; cy: number };
}

export interface View {
  /** Degrees. Turns the ground plane, -60 to 60. */
  yaw: number;
  /** Degrees. Camera elevation, 25 (low) to 65 (high). */
  pitch: number;
}

export const VIEW_LIMITS = { yaw: [-60, 60], pitch: [25, 65] } as const;
export const DEFAULT_VIEW: View = { yaw: -30, pitch: 45 };
const RAD = Math.PI / 180;

/** Projects a world point (ground x, ground y, height) to screen offsets from the origin. */
export function project(view: View, gx: number, gy: number, gz: number): [number, number] {
  const yaw = view.yaw * RAD;
  const el = view.pitch * RAD;
  const x = gx * Math.cos(yaw) - gy * Math.sin(yaw);
  const y = gx * Math.sin(yaw) + gy * Math.cos(yaw);
  return [x, y * Math.sin(el) - gz * Math.cos(el)];
}

type Rgb = [number, number, number];
type Prop = "x" | "y" | "w" | "h" | "a" | "rad" | "rot" | "d" | "ht";
const PROPS: Prop[] = ["x", "y", "w", "h", "a", "rad", "rot", "d", "ht"];

interface Cell {
  // Presented values and velocities.
  v: Record<Prop, number>;
  vel: Record<Prop, number>;
  goal: Record<Prop, number>;
  z: number;
  idx: number; // day index
  topR: number;
  depth: Depth | null;
  hit: number[][]; // polygons last drawn as a column, for picking
  tone: Tone;
  rgb: Rgb; // presented colour
  from: Rgb;
  toneA: number; // presented tone alpha
  fromToneA: number;
  colorT: number; // 0..1 cross-fade progress
  start: number; // time the cell begins to move
}

interface Palette {
  bg: Rgb;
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
  private palette: Palette = { bg: [255, 255, 255], ink: [0, 0, 0], hl: [255, 102, 0], ghostAlpha: 0.08 };
  private raf = 0;
  private last = 0;
  private acc = 0;
  private seeded = false;
  private shimmerOn = false;
  private shimmerStart = 0;
  private shimmerX: [number, number] = [0, 1];
  // The 3D view, in degrees, on the same spring as the cells.
  private view: View = { ...DEFAULT_VIEW };
  private viewVel = { yaw: 0, pitch: 0 };
  private viewGoal: View = { ...DEFAULT_VIEW };
  private depthActive = false;

  constructor(
    private canvas: HTMLCanvasElement,
    count: number,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is unavailable");
    this.ctx = ctx;
    this.readPalette();
    this.resize();
    for (let i = 0; i < count; i++) this.cells.push(this.blank(i));
    this.order = [...this.cells];
    window.addEventListener("resize", () => this.resize());
    // The canvas covers the window; it measures itself again whenever that changes size, including
    // the changes a phone's toolbars or a page restored from the back-forward cache make without a resize event.
    new ResizeObserver(() => this.resize()).observe(canvas);
    window.addEventListener("pageshow", () => this.resize());
    // A hidden tab throttles frames; when it returns, show the settled scene at once.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        this.resize();
        this.snapAll();
        this.kick();
      }
    });
  }

  get size(): number {
    return this.cells.length;
  }

  private blank(idx: number): Cell {
    const zero = { x: 0, y: 0, w: 0, h: 0, a: 0, rad: 0, rot: 0, d: 0, ht: 0 };
    return {
      v: { ...zero },
      vel: { ...zero },
      goal: { ...zero },
      z: 0,
      idx,
      topR: 0,
      depth: null,
      hit: [],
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return; // a 0-size window has nothing to draw; the next resize measures again
    if (w === this.w && h === this.h && dpr === this.dpr && this.canvas.width === Math.round(w * dpr)) return this.kick();
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.kick();
  }

  /** Re-reads theme colours; call after the theme changes. Cells recolour in place. */
  readPalette() {
    const css = getComputedStyle(document.documentElement);
    this.palette = {
      bg: cssRgb(css.getPropertyValue("--th-bg-page").trim() || "#fff", [255, 255, 255]),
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
    const spread = snap ? 0 : Math.min(opts.spread ?? MOTION.spread.default, MOTION.maxSpread);
    const n = this.cells.length;
    this.cells.forEach((c, i) => {
      const t = targets[i];
      if (!t) {
        c.goal = { ...c.goal, w: 0, h: 0, a: 0, rad: 0, d: 0, ht: 0 };
        c.depth = null;
      } else if (t.hold) {
        c.goal = { ...c.goal, a: 0, d: 0, ht: 0 };
        c.depth = null;
        c.from = [...c.rgb];
      } else {
        const radius = t.radius ?? Math.min(t.w, t.h) * 0.24;
        if (!this.seeded) {
          // The first scene grows in place instead of flying in from nowhere.
          c.v = { x: t.x, y: t.y, w: 0, h: 0, a: 0, rad: 0, rot: t.rot ?? 0, d: 0, ht: 0 };
        }
        // A column keeps its flat 2D place; the projection takes over as `d` rises.
        c.goal = t.depth
          ? { ...c.goal, a: t.alpha ?? 1, d: 1, ht: t.depth.ht }
          : { x: t.x, y: t.y, w: t.w, h: t.h, a: t.alpha ?? 1, rad: radius, rot: t.rot ?? 0, d: 0, ht: 0 };
        c.depth = t.depth ?? null;
        c.topR = t.top ?? 0;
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
    this.depthActive = targets.some((t) => t?.depth);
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
    c.vel = { x: 0, y: 0, w: 0, h: 0, a: 0, rad: 0, rot: 0, d: 0, ht: 0 };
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

  /** Drops every cell at once, with no travel. */
  release() {
    this.to([], { spread: 0 });
    this.snapAll();
  }

  /** Puts every cell and the view on its target, with no travel. */
  private snapAll() {
    for (const c of this.cells) this.snapCell(c);
    this.view = { ...this.viewGoal };
    this.viewVel = { yaw: 0, pitch: 0 };
    this.acc = 0;
  }

  /** The 3D view in degrees. */
  getView(): View {
    return { ...this.viewGoal };
  }

  /**
   * Turns and tilts the 3D view. The view follows on the same spring as the cells,
   * or at once with `instant` or reduced motion. Values are clamped to VIEW_LIMITS.
   */
  setView(view: Partial<View>, opts: { instant?: boolean } = {}) {
    const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));
    this.viewGoal = {
      yaw: clamp(view.yaw ?? this.viewGoal.yaw, VIEW_LIMITS.yaw),
      pitch: clamp(view.pitch ?? this.viewGoal.pitch, VIEW_LIMITS.pitch),
    };
    if (opts.instant || reduced()) {
      this.view = { ...this.viewGoal };
      this.viewVel = { yaw: 0, pitch: 0 };
    }
    this.kick();
  }

  /** Springs the yaw to the nearest of the given stops, as on release after a drag. */
  snapYaw(stops: readonly number[] = [-30, 0, 30]) {
    const yaw = this.viewGoal.yaw;
    const nearest = stops.reduce((a, b) => (Math.abs(b - yaw) < Math.abs(a - yaw) ? b : a));
    this.setView({ yaw: nearest });
  }

  /** The day under a screen point while a 3D view is showing, front-most first. */
  pick(x: number, y: number): number | null {
    if (!this.depthActive) return null;
    for (let k = this.order.length - 1; k >= 0; k--) {
      const c = this.order[k]!;
      if (c.v.d < 0.5) continue;
      if (c.hit.some((poly) => inside(poly, x, y))) return c.idx;
    }
    return null;
  }

  /** Where a day's column top is on screen, for a label. Null when it is not a column. */
  anchor(idx: number): { x: number; y: number } | null {
    const face = this.cells[idx]?.hit.at(-1);
    if (!face || face.length < 8) return null;
    return { x: (face[0]! + face[2]! + face[4]! + face[6]!) / 4, y: Math.min(face[1]!, face[3]!, face[5]!, face[7]!) };
  }

  private frame(now: number) {
    this.raf = 0;
    const gap = this.last ? now - this.last : 0;
    // After a long gap (a throttled or hidden tab) a spring would crawl: arrive instead.
    if (gap > 100) this.snapAll();
    const dt = this.last ? Math.min(0.033, gap / 1000) : 0;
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
    for (let s = 0; s < steps; s++) {
      for (const k of ["yaw", "pitch"] as const) {
        this.viewVel[k] += (-stiffness * (this.view[k] - this.viewGoal[k]) - damping * this.viewVel[k]) * STEP;
        this.view[k] += this.viewVel[k] * STEP;
      }
    }
    for (const k of ["yaw", "pitch"] as const) {
      if (Math.abs(this.view[k] - this.viewGoal[k]) > 0.05 || Math.abs(this.viewVel[k]) > 0.05) moving = true;
      else {
        this.view[k] = this.viewGoal[k];
        this.viewVel[k] = 0;
      }
    }

    ctx.clearRect(0, 0, this.w, this.h);
    const [sx0, sx1] = this.shimmerX;
    const phase = ((now - this.shimmerStart) / MOTION.shimmerMs) % 1;
    // A band of flat alpha steps, 7 columns wide, moves one column at a time across the year's 53 columns.
    const COLS = 53;
    const centre = Math.floor(phase * (COLS + MOTION.scanBand.length)) - (MOTION.scanBand.length >> 1);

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
          const tol = p === "rot" || p === "a" || p === "d" ? 0.002 : EPS;
          if (Math.abs(c.v[p] - c.goal[p]) > tol || Math.abs(c.vel[p]) > EPS) moving = true;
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
    }

    // Columns draw back to front once any cell is (becoming) a column.
    const columns = this.cells.some((c) => c.v.d > 0.002 || c.goal.d > 0);
    let order = this.order;
    if (columns) {
      const yaw = this.view.yaw * RAD;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const depthOf = (c: Cell) => (c.depth ? c.depth.gx * sin + c.depth.gy * cos : -1e9);
      order = [...this.order].sort((a, b) => depthOf(a) - depthOf(b));
    }

    for (const c of order) {
      const { x, y, w, h, a, rad, rot, d } = c.v;
      let alpha = Math.max(0, Math.min(1, a)) * c.toneA;
      if (this.shimmerOn && w > 0.2) {
        const col = Math.round(((x - sx0) / Math.max(1, sx1 - sx0)) * (COLS - 1));
        const step = MOTION.scanBand[col - centre + (MOTION.scanBand.length >> 1)];
        if (step !== undefined) alpha = Math.max(alpha, step);
      }
      if (d > 0.002 && c.depth) {
        c.hit = this.drawColumn(c, alpha);
        continue;
      }
      c.hit = [];
      if (alpha < 0.004 || w < 0.2 || h < 0.2) continue;
      ctx.fillStyle = `rgba(${c.rgb[0] | 0},${c.rgb[1] | 0},${c.rgb[2] | 0},${alpha.toFixed(3)})`;
      const cw = Math.max(0, w);
      const ch = Math.max(0, h);
      const r = Math.max(0, Math.min(rad, cw / 2, ch / 2));
      ctx.beginPath();
      if (c.topR > 0) {
        const t = Math.min(c.topR, cw / 2, ch);
        ctx.roundRect(x - cw / 2, y - ch / 2, cw, ch, [t, t, 0, 0]);
        ctx.fill();
      } else if (Math.abs(rot) > 0.001) {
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

  /**
   * Draws one day as a column: two side faces shaded 0.72 and 0.5, then the top at full
   * tone. While `d` is below 1 the corners blend from the flat rectangle to the projection.
   * Returns the faces as polygons, for picking.
   */
  private drawColumn(c: Cell, alpha: number): number[][] {
    const { ctx } = this;
    const dep = c.depth!;
    const { x, y, w, h, d, ht } = c.v;
    const half = dep.s / 2;
    const o = dep.place?.(this.view) ?? dep;
    const corners: [number, number][] = [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ];
    const flat: [number, number][] = [
      [x - w / 2, y - h / 2],
      [x + w / 2, y - h / 2],
      [x + w / 2, y + h / 2],
      [x - w / 2, y + h / 2],
    ];
    const base = corners.map(([dx, dy], k) => {
      const [px, py] = project(this.view, dep.gx + dx, dep.gy + dy, 0);
      return [flat[k]![0] + (o.cx + px - flat[k]![0]) * d, flat[k]![1] + (o.cy + py - flat[k]![1]) * d] as [number, number];
    });
    const lift = Math.max(0, ht) * Math.cos(this.view.pitch * RAD);
    const top = base.map(([px, py]) => [px, py - lift] as [number, number]);
    const yaw = this.view.yaw * RAD;
    const polys: number[][] = [];
    const bg = this.palette.bg;
    const shade = (f: number, a: number) => {
      const r = bg[0] + (c.rgb[0] - bg[0]) * f;
      const g = bg[1] + (c.rgb[1] - bg[1]) * f;
      const b = bg[2] + (c.rgb[2] - bg[2]) * f;
      return `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`;
    };
    if (lift > 0.5 && alpha > 0.004) {
      // Edge k runs from corner k to corner k+1; its outward normal in the ground plane.
      const normals: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      normals.forEach(([nx, ny], k) => {
        if (nx * Math.sin(yaw) + ny * Math.cos(yaw) <= 0.01) return;
        const lit = nx * Math.cos(yaw) - ny * Math.sin(yaw) >= 0;
        const k2 = (k + 1) % 4;
        const poly = [base[k]![0], base[k]![1], base[k2]![0], base[k2]![1], top[k2]![0], top[k2]![1], top[k]![0], top[k]![1]];
        ctx.fillStyle = shade(lit ? 0.72 : 0.5, alpha);
        ctx.beginPath();
        ctx.moveTo(poly[0]!, poly[1]!);
        for (let q = 2; q < 8; q += 2) ctx.lineTo(poly[q]!, poly[q + 1]!);
        ctx.closePath();
        ctx.fill();
        polys.push(poly);
      });
    }
    const face = top.flatMap(([px, py]) => [px, py]);
    if (alpha > 0.004) {
      ctx.fillStyle = `rgba(${c.rgb[0] | 0},${c.rgb[1] | 0},${c.rgb[2] | 0},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(face[0]!, face[1]!);
      for (let k = 2; k < 8; k += 2) ctx.lineTo(face[k]!, face[k + 1]!);
      ctx.closePath();
      ctx.fill();
    }
    polys.push(face);
    return polys;
  }
}

/** Point in polygon, for a flat [x0, y0, x1, y1, ...] list. */
function inside(poly: number[], px: number, py: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i]!;
    const yi = poly[i + 1]!;
    const xj = poly[j]!;
    const yj = poly[j + 1]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
