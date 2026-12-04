// The ambient field: a quiet background of days behind every page. One fixed canvas holds a grid
// of ghost squares. A wave crosses it now and then, each square taking the level of a day of the
// year on show; the pointer lifts squares near it; a scene change sends one ring outward; the
// loader waves faster. It is the same idea as the scenes: only days.
//
// Cost rules: one canvas, devicePixelRatio capped at 2, drawing only while a wave, ring or lift
// is active (no requestAnimationFrame loop at idle), paused when the tab is hidden, and a frame
// budget of 2ms. Reduced motion keeps the static grid and nothing else.

import type { Year } from "./layouts";
import { levels as levelsOf } from "./layouts";
import { reduced } from "../ui/anim";

/** Pages tell the ambient field what is on show through these events, so no page imports it. */
export const AMBIENT_EVENTS = {
  /** detail: Year[]; the calendars the wave takes its levels from (one, or both people). */
  years: "recap:years",
  /** detail: boolean; the loader waves every 2.4s while true. */
  loading: "recap:loading",
  /** detail: { x, y }; a scene changed, the ring starts at this point. */
  scene: "recap:scene",
} as const;

const WAVE_EVERY_MS = 9000;
const LOADER_EVERY_MS = 2400;
const WAVE_CROSS_MS = 2400;
/** The wave is a diagonal band this wide (as a share of the diagonal), never the whole screen at once. */
const BAND = 0.3;
/** Across the band, a cell rises, holds and falls in the 300 : 600 : 1600 proportions of the spec. */
const RISE_SHARE = 300 / 2500;
const HOLD_SHARE = 600 / 2500;
/** The band's leading edge runs from 0 to 1 + BAND in WAVE_CROSS_MS, so its tail has left by the end. */
const WAVE_LIFE_MS = WAVE_CROSS_MS;
/** Clear space kept around anything that carries text or takes a click. */
const CLEAR_PAD = 12;
/** Per theme: the resting alpha of every cell and the wave's peak. Light ink on a near-black page reads weaker, so Dark and Dim are stronger. */
const ALPHA = {
  light: { rest: 0.05, peak: 0.12 },
  dark: { rest: 0.09, peak: 0.16 },
  dim: { rest: 0.08, peak: 0.15 },
} as const;
/** The pointer lifts cells to this share of the wave's peak. */
const LIFT_SHARE = 0.8;
const HL_PEAK = 0.35;
const RING_MS = 700;
const RING_PEAK = 0.08;
const LIFT_RADIUS = 96;
const LIFT_FALL_MS = 600;
const FRAME_BUDGET_MS = 2;
/** Calendars and other dense grids of day cells carry data-clear: the ambient grid is not drawn inside them or within one pitch, so two grids never overlap. Their labels clear the same way. */
const CLEAR = "[data-clear]";
const CLEAR_LABELS = ".marks > .mark";

/** What counts as content or a control: no square is drawn under these boxes or within CLEAR_PAD of them. */
const QUIET = ".nav, .story-top, .slot, .tpl-grid, button, a, input, select, label, .btn, .chip, .tpl, .post-grid, .studio-bar, .land-actions, .headline, .display, .lede, .eyebrow, .caption, .stats, .lang-rows, .score, .studio-frame, .studio-panel, .landing-title, .loader-who, .story-bar, .persona-words, .persona-field, .figure, .stat, .tag, .marks > *";

const tell = <T>(name: string, detail: T) => document.dispatchEvent(new CustomEvent(name, { detail }));
/** What the pages call: no page needs to know the ambient field exists. */
export const ambient = {
  years: (y: Year[]) => tell(AMBIENT_EVENTS.years, y),
  loading: (on: boolean) => tell(AMBIENT_EVENTS.loading, on),
  scene: (x: number, y: number) => tell(AMBIENT_EVENTS.scene, { x, y }),
};

export interface Ambient {
  /** Mean and worst frame cost in ms over the last 120 frames. */
  cost(): { mean: number; max: number; worst: number; frames: number };
  /** Starts one wave now (the pages never need this; the checks do). */
  wave(): void;
}

interface Source {
  level: Uint8Array;
  busy: Uint8Array;
  /** Cells that ever light up for this year: the wave only visits these. */
  lit: Int32Array;
}

interface Wave {
  start: number;
  source: number;
}

export function startAmbient(): Ambient {
  const canvas = document.createElement("canvas");
  canvas.id = "ambient";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d")!;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let pitch = 16;
  let size = 10;
  let cols = 0;
  let rows = 0;
  let ink = "#000";
  let hl = "#cf0";
  let ghost: number = ALPHA.light.rest;
  let peak: number = ALPHA.light.peak;
  let sprites: { ink: HTMLCanvasElement; hl: HTMLCanvasElement } | null = null;
  let quiet = new Uint8Array(0);
  /** Cells inside a calendar's box (or its labels) or within one pitch of it: the calendar draws there, so the grid is not. */
  let hole = new Uint8Array(0);
  let sources: Source[] = [];
  let years: Year[] = [];
  const waves: Wave[] = [];
  let ring: { start: number; x: number; y: number } | null = null;
  let lift = new Float32Array(0);
  const lifted = new Set<number>();
  let pointer: { x: number; y: number } | null = null;
  let raf = 0;
  let timer = 0;
  let loading = false;
  let nextSource = 0;
  let lastFrame = 0;
  const costs: number[] = [];
  let worst = 0;

  const finePointer = matchMedia("(pointer: fine)");

  // ---- Colours and sprites: re-read on a theme change ----
  const sprite = (color: string): HTMLCanvasElement => {
    const s = document.createElement("canvas");
    s.width = s.height = Math.max(1, Math.round(size * dpr));
    const g = s.getContext("2d")!;
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(0, 0, s.width, s.height, s.width * 0.24);
    g.fill();
    return s;
  };
  const readTheme = () => {
    const css = getComputedStyle(document.documentElement);
    ink = css.getPropertyValue("--cell-ink").trim() || "#000";
    hl = css.getPropertyValue("--hl").trim() || "#cf0";
    const theme = document.documentElement.dataset.theme;
    const a = ALPHA[theme === "dark" || theme === "dim" ? theme : "light"];
    ghost = a.rest;
    peak = a.peak;
    sprites = { ink: sprite(ink), hl: sprite(hl) };
  };

  // ---- Layout: the grid, the content it sits under, the days it shows ----
  const measureQuiet = () => {
    const boxes = [...document.querySelectorAll<HTMLElement>(QUIET)]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    // A headline, figure or eyebrow also clears the margin to its left on its rows, so no lone square is left lit beside it.
    for (const e of document.querySelectorAll<HTMLElement>(".scene .headline, .scene .display, .scene .figure, .scene .eyebrow")) {
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) boxes.push(new DOMRect(0, r.top, r.right, r.height));
    }
    const slots: { left: number; right: number; top: number; bottom: number }[] = [];
    for (const e of document.querySelectorAll<HTMLElement>(CLEAR)) {
      const scene = e.closest(".scene");
      if (scene?.classList.contains("leaving")) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) slots.push(r);
      for (const m of scene?.querySelectorAll<HTMLElement>(CLEAR_LABELS) ?? []) {
        const q = m.getBoundingClientRect();
        if (q.width > 0 && q.height > 0) slots.push(q);
      }
    }
    const nextQuiet = new Uint8Array(cols * rows);
    const nextHole = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) {
      const x = c * pitch + size / 2;
      for (let r = 0; r < rows; r++) {
        const y = r * pitch + size / 2;
        if (boxes.some((b) => x >= b.left - CLEAR_PAD && x <= b.right + CLEAR_PAD && y >= b.top - CLEAR_PAD && y <= b.bottom + CLEAR_PAD)) nextQuiet[c * rows + r] = 1;
        if (slots.some((b) => x + size / 2 >= b.left - pitch && x - size / 2 <= b.right + pitch && y + size / 2 >= b.top - pitch && y - size / 2 <= b.bottom + pitch)) nextHole[c * rows + r] = 1;
      }
    }
    const changed = nextQuiet.length !== quiet.length || nextQuiet.some((v, i) => v !== quiet[i]) || nextHole.some((v, i) => v !== hole[i]);
    quiet = nextQuiet;
    hole = nextHole;
    return changed;
  };

  /** Marks a 3x3 block of cells around (c, r). */
  const block = (busy: Uint8Array, c: number, r: number) => {
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (c + dc >= 0 && c + dc < cols && r + dr >= 0 && r + dr < rows) busy[(c + dc) * rows + (r + dr)] = 1;
  };

  const litOf = (level: Uint8Array, busy: Uint8Array): Int32Array => {
    const out: number[] = [];
    for (let i = 0; i < level.length; i++) if (level[i]! > 0 || busy[i] === 1) out.push(i);
    return Int32Array.from(out);
  };

  /** A fixed, seeded pattern for pages with no calendar on show. It is never presented as anyone's data. */
  const seededPattern = (): Source => {
    const level = new Uint8Array(cols * rows);
    const busy = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const seed = Math.sin((c % 53) * 12.9898 + (r % 7) * 78.233) * 43758.5453;
        const v = seed - Math.floor(seed);
        level[c * rows + r] = (r % 7 === 0 || r % 7 === 6 ? v > 0.7 : v > 0.35) ? 1 + Math.floor(v * 4) : 0;
      }
    }
    block(busy, Math.floor(cols * 0.4), Math.floor(rows / 2));
    return { level, busy, lit: litOf(level, busy) };
  };

  const sourceOf = (y: Year): Source => {
    const lv = levelsOf(y);
    const first = y.calendar[0]?.weekday ?? 0;
    const weeks = Math.ceil((y.calendar.length + first) / 7);
    let best = 0;
    y.calendar.forEach((d, i) => (d.count > (y.calendar[best]?.count ?? 0) ? (best = i) : 0));
    const level = new Uint8Array(cols * rows);
    const busy = new Uint8Array(cols * rows);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const day = (c % weeks) * 7 + (r % 7) - first;
        if (day < 0 || day >= y.calendar.length) continue;
        level[c * rows + r] = lv[day] ?? 0;
      }
    }
    // One 3x3 block where the band crosses the busiest day's column, near the middle of the screen.
    const at = first + best;
    const wk = Math.floor(at / 7);
    const dow = at % 7;
    let bc = -1;
    for (let c = Math.floor(cols * 0.25); c < cols && bc < 0; c++) if (c % weeks === wk) bc = c;
    if (bc < 0) for (let c = 0; c < cols && bc < 0; c++) if (c % weeks === wk) bc = c;
    let br = -1;
    for (let k = 0; k < rows && br < 0; k++) {
      for (const r of [Math.floor(rows / 2) + k, Math.floor(rows / 2) - k]) if (r >= 0 && r < rows && r % 7 === dow && br < 0) br = r;
    }
    if (bc >= 0 && br >= 0) block(busy, bc, br);
    return { level, busy, lit: litOf(level, busy) };
  };

  const buildSources = () => {
    sources = years.length ? years.map(sourceOf) : [seededPattern()];
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    const phone = matchMedia("(max-width: 640px)").matches;
    pitch = phone ? 12 : 16;
    size = phone ? 8 : 10;
    cols = Math.ceil(W / pitch);
    rows = Math.ceil(H / pitch);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    lift = new Float32Array(cols * rows);
    lifted.clear();
    readTheme();
    measureQuiet();
    buildSources();
    still = null;
    paint(performance.now());
  };

  // ---- The still grid is drawn once; a frame draws it back and then only what moves on top ----
  let still: HTMLCanvasElement | null = null;
  const drawStill = () => {
    if (!sprites || !canvas.width || !canvas.height) return; // a 0-size window (a viewport switch) has nothing to draw
    still = document.createElement("canvas");
    still.width = canvas.width;
    still.height = canvas.height;
    const g = still.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (hole[c * rows + r]) continue;
        g.globalAlpha = ghost;
        g.drawImage(sprites.ink, c * pitch, r * pitch, size, size);
      }
    }
  };

  const dot = (i: number, a: number, useHl: boolean) => {
    if (!sprites) return;
    if (quiet[i] === 1 || hole[i] === 1) return; // under content the grid stays at rest: waves, the flash and the lift skip it
    // Squares barely above the still grid's own alpha would not show; leave them out.
    if (a <= ghost * 1.15) return;
    ctx.globalAlpha = a;
    ctx.drawImage(useHl ? sprites.hl : sprites.ink, Math.floor(i / rows) * pitch, (i % rows) * pitch, size, size);
  };

  function paint(now: number) {
    if (!sprites) return;
    if (!still) drawStill();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    if (still) ctx.drawImage(still, 0, 0, W, H);

    for (const w of waves) {
      const src = sources[w.source % sources.length];
      if (!src) continue;
      // The band's leading edge, as a position along the diagonal; the band trails BAND behind it.
      const front = ((now - w.start) / WAVE_CROSS_MS) * (1 + BAND);
      for (const i of src.lit) {
        const c = (i / rows) | 0;
        const r = i - c * rows;
        const age = (front - (c / cols + r / rows) / 2) / BAND;
        if (age < 0 || age > 1) continue;
        const e = age < RISE_SHARE ? age / RISE_SHARE : age < RISE_SHARE + HOLD_SHARE ? 1 : 1 - (age - RISE_SHARE - HOLD_SHARE) / (1 - RISE_SHARE - HOLD_SHARE);
        if (src.busy[i] === 1) dot(i, e * HL_PEAK, true);
        else dot(i, e * peak * (src.level[i]! / 4), false);
      }
    }

    if (ring) {
      const t = (now - ring.start) / RING_MS;
      const radius = t * Math.max(W, H) * 0.55;
      for (let c = 0; c < cols; c++) {
        const dx = c * pitch + size / 2 - ring.x;
        if (Math.abs(dx) > radius + 28) continue;
        for (let r = 0; r < rows; r++) {
          const d = Math.abs(Math.hypot(dx, r * pitch + size / 2 - ring.y) - radius);
          if (d < 28) dot(c * rows + r, (1 - d / 28) * (1 - t) * RING_PEAK, false);
        }
      }
    }
    for (const i of lifted) dot(i, peak * LIFT_SHARE * lift[i]!, false);
    ctx.globalAlpha = 1;
  }

  // ---- The loop: runs only while something moves ----
  const stepLift = (dt: number) => {
    for (const i of lifted) {
      const c = Math.floor(i / rows);
      const r = i % rows;
      const near = pointer ? Math.hypot(c * pitch + size / 2 - pointer.x, r * pitch + size / 2 - pointer.y) < LIFT_RADIUS : false;
      let v = lift[i]!;
      // Rising follows the field spring's feel (stiffness 140, damping 22); falling takes 600ms.
      v = near ? v + (1 - v) * Math.min(1, dt * 0.012) : v - dt / LIFT_FALL_MS;
      if (!near && v <= 0) {
        lift[i] = 0;
        lifted.delete(i);
      } else lift[i] = Math.min(1, v);
    }
  };

  const frame = (now: number) => {
    raf = 0;
    const t0 = performance.now();
    const dt = lastFrame ? Math.min(64, now - lastFrame) : 16;
    lastFrame = now;
    for (let k = waves.length - 1; k >= 0; k--) if (now - waves[k]!.start > WAVE_LIFE_MS) waves.splice(k, 1);
    if (ring && now - ring.start > RING_MS) ring = null;
    stepLift(dt);
    paint(now);
    const spent = performance.now() - t0;
    worst = Math.max(worst, spent);
    costs.push(spent);
    if (costs.length > 120) costs.shift();
    if (waves.length || ring || lifted.size) raf = requestAnimationFrame(frame);
    else lastFrame = 0;
  };

  const kick = () => {
    if (!raf && !document.hidden && !reduced()) raf = requestAnimationFrame(frame);
  };

  // ---- Waves ----
  const startWave = () => {
    if (document.hidden || reduced()) return;
    measureQuiet();
    drawStill(); // rebuilt here, between frames, so no frame pays for it
    waves.push({ start: performance.now(), source: nextSource++ });
    kick();
  };

  const schedule = () => {
    clearTimeout(timer);
    if (reduced()) return;
    timer = window.setTimeout(
      () => {
        startWave();
        schedule();
      },
      loading ? LOADER_EVERY_MS : WAVE_EVERY_MS,
    );
  };

  // ---- Wiring ----
  // The clear boxes follow the layout: re-measured when the page scrolls or its content changes.
  let remeasureTimer = 0;
  const remeasure = () => {
    cancelAnimationFrame(remeasureTimer);
    remeasureTimer = requestAnimationFrame(() => {
      if (!measureQuiet() && still) return;
      drawStill();
      paint(performance.now());
    });
  };
  window.addEventListener("scroll", remeasure, { capture: true, passive: true });
  const app = document.getElementById("app");
  // A scene's slot appears deeper than #app's own children, so the whole page is watched and the measure is debounced.
  let mutTimer = 0;
  if (app) new MutationObserver(() => {
    clearTimeout(mutTimer);
    mutTimer = window.setTimeout(remeasure, 120);
  }).observe(app, { childList: true, subtree: true });
  window.addEventListener("resize", () => {
    resize();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lastFrame = 0;
    } else {
      waves.length = 0;
      ring = null;
      paint(performance.now());
      schedule();
    }
  });
  new MutationObserver(() => {
    readTheme();
    still = null;
    paint(performance.now());
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => {
    waves.length = 0;
    ring = null;
    lifted.clear();
    lift.fill(0);
    paint(performance.now());
    schedule();
  });

  document.addEventListener(AMBIENT_EVENTS.years, (e) => {
    years = (e as CustomEvent<Year[]>).detail ?? [];
    buildSources();
  });
  document.addEventListener(AMBIENT_EVENTS.loading, (e) => {
    loading = Boolean((e as CustomEvent<boolean>).detail);
    if (loading) startWave();
    schedule();
  });
  document.addEventListener(AMBIENT_EVENTS.scene, (e) => {
    if (reduced() || document.hidden) return;
    const d = (e as CustomEvent<{ x: number; y: number }>).detail;
    measureQuiet();
    drawStill();
    ring = { start: performance.now(), x: d?.x ?? W / 2, y: d?.y ?? H / 2 };
    kick();
  });

  // The pointer lifts squares near it: desktop only, touch does nothing.
  window.addEventListener("pointermove", (e) => {
    if (reduced() || !finePointer.matches || e.pointerType === "touch") return;
    pointer = { x: e.clientX, y: e.clientY };
    const span = Math.ceil(LIFT_RADIUS / pitch);
    const c0 = Math.floor(pointer.x / pitch);
    const r0 = Math.floor(pointer.y / pitch);
    for (let c = Math.max(0, c0 - span); c <= Math.min(cols - 1, c0 + span); c++) {
      for (let r = Math.max(0, r0 - span); r <= Math.min(rows - 1, r0 + span); r++) {
        if (Math.hypot(c * pitch + size / 2 - pointer.x, r * pitch + size / 2 - pointer.y) < LIFT_RADIUS) lifted.add(c * rows + r);
      }
    }
    kick();
  });
  document.documentElement.addEventListener("pointerleave", () => {
    pointer = null;
    kick();
  });

  resize();
  // The first wave comes soon after the page settles, then every 9s.
  if (!reduced()) {
    window.setTimeout(startWave, 900);
    schedule();
  }

  return {
    cost() {
      const frames = costs.length;
      return { mean: frames ? costs.reduce((a, b) => a + b, 0) / frames : 0, max: frames ? Math.max(...costs) : 0, worst, frames };
    },
    wave: startWave,
  };
}

export { FRAME_BUDGET_MS };
