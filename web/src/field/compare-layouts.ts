// Layouts for the comparison. The compare field holds two years of cells:
// cells 0..365 are person A's days and cells 366..731 are person B's.
// A is ink; B is the highlight at the same four levels, so the two read as one scale.

import type { Recap } from "../data/api";
import type { Target } from "./field";
import * as layout from "./layouts";
import { INK, shares, type Box } from "./layouts";
import type { Pair, Person, ScoreRow } from "../data/compare-data";

/** Cells for each person. A leap year fills all of them. */
export const SLOTS = 366;
export const CELLS = SLOTS * 2;

const HOLD: Target = { x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true };

/** A's targets then B's, each padded to its half of the field. */
export function pair(a: Target[], b: Target[]): Target[] {
  const fill = (xs: Target[]) => Array.from({ length: SLOTS }, (_, i) => xs[i] ?? HOLD);
  return [...fill(a), ...fill(b)];
}

/** Empty days draw at the theme's ghost alpha; B needs it spelled out because its tone is the highlight. */
const ghostAlpha = () => Number(getComputedStyle(document.documentElement).getPropertyValue("--cell-ghost-alpha")) || 0.08;

type Paint = Pick<Target, "tone" | "alpha">;

/** A is ink at `s`; B is the highlight at `s`. */
export function inkAt(who: Person, s: number): Paint {
  return who === "a" ? { tone: { ink: s } } : { tone: { hl: true }, alpha: s };
}

export function ghost(who: Person): Paint {
  return who === "a" ? { tone: { ghost: true } } : { tone: { hl: true }, alpha: ghostAlpha() };
}

/** Level 0 is an empty day; 1 to 4 pick one of the four ink levels. */
export function paint(who: Person, level: number): Paint {
  return level === 0 ? ghost(who) : inkAt(who, INK[level - 1]!);
}

/** One person's calendar in a box, painted from the shared levels. */
export function calendarOf(who: Person, r: Recap, box: Box, lv: number[], halves = false): Target[] {
  return layout.calendar(r, box, { halves }).map((t, i) => ({ ...t, ...paint(who, lv[i] ?? 0) }));
}

/** Two calendars, A in one box and B in another, on one scale. */
export function calendars(p: Pair, lv: { a: number[]; b: number[] }, boxA: Box, boxB: Box, halves = false): Target[] {
  return pair(calendarOf("a", p.a, boxA, lv.a, halves), calendarOf("b", p.b, boxB, lv.b, halves));
}

/** Month label band above each month block, in px. */
export const MONTH_LABEL = 22;

export interface MonthGrids {
  targets: Target[];
  /** Each month's block, label band included, in viewport px. */
  blocks: Box[];
  /** False when the months are too small for their names. */
  labels: boolean;
}

/**
 * Twelve month grids like a wall calendar: each month is a 7-column grid of its days.
 * The arrangement (6, 4 or 3 months across) is whichever gives the largest squares in the box.
 */
/** The arrangement (6, 4 or 3 months across) that gives the largest squares in a room, with one cell of gap between months. */
export function monthFit(room: { w: number; h: number }) {
  const fit = (cols: number, band: number) => {
    const rows = Math.ceil(12 / cols);
    const pw = room.w / (8 * cols - 1);
    const ph = (room.h - rows * band) / (7 * rows - 1);
    return { cols, rows, band, p: Math.max(1, Math.min(pw, ph, layout.maxPitch())) };
  };
  const pick = (band: number) => [6, 4, 3].map((c) => fit(c, band)).reduce((a, b) => (b.p > a.p ? b : a));
  // A month narrower than its name drops the names and gives their rows to the squares.
  let best = pick(MONTH_LABEL);
  if (7 * best.p < layout.MONTH_NAME_W) best = pick(0);
  const labels = best.band > 0;
  return { ...best, labels, w: best.cols * 7 * best.p + (best.cols - 1) * best.p, h: best.rows * (best.band + 6 * best.p) + (best.rows - 1) * best.p };
}

export function monthGrids(who: Person, r: Recap, box: Box, lv: number[]): MonthGrids {
  const best = monthFit(box);
  const { cols, rows, p, band } = best;
  const gx = p;
  const gy = p;
  const bw = 7 * p;
  const bh = band + 6 * p;
  const ox = box.x + (box.w - (cols * bw + (cols - 1) * gx)) / 2;
  const oy = box.y + (box.h - (rows * bh + (rows - 1) * gy)) / 2;
  const blocks: Box[] = Array.from({ length: 12 }, (_, m) => ({ x: ox + (m % cols) * (bw + gx), y: oy + Math.floor(m / cols) * (bh + gy), w: bw, h: bh }));
  const targets = r.calendar.map((d, i) => {
    const m = Number(d.date.slice(5, 7)) - 1;
    const dom = Number(d.date.slice(8, 10)) - 1;
    const first = (d.weekday - (dom % 7) + 7) % 7; // weekday of the 1st
    const block = blocks[m]!;
    return {
      x: block.x + d.weekday * p + p / 2,
      y: block.y + band + Math.floor((first + dom) / 7) * p + p / 2,
      w: p * 0.8,
      h: p * 0.8,
      ...paint(who, lv[i] ?? 0),
    };
  });
  return { targets, blocks, labels: best.labels };
}

/** Both people's month grids, each in its own box. */
export function monthGridPair(p: Pair, lv: { a: number[]; b: number[] }, boxA: Box, boxB: Box): { targets: Target[]; a: Box[]; b: Box[]; labels: boolean } {
  const a = monthGrids("a", p.a, boxA, lv.a);
  const b = monthGrids("b", p.b, boxB, lv.b);
  return { targets: pair(a.targets, b.targets), a: a.blocks, b: b.blocks, labels: a.labels && b.labels };
}

/** Two 3D years on one height scale; A columns in ink, B columns in the highlight. */
export function columns(p: Pair, boxA: Box, boxB: Box): Target[] {
  const max = Math.max(1, ...p.a.calendar.map((d) => d.count), ...p.b.calendar.map((d) => d.count));
  const one = (who: Person, r: Recap, box: Box) =>
    layout.depthTargets({ calendar: r.calendar }, box, { max }).map((t, i) => ({ ...t, ...(r.calendar[i]!.count === 0 ? ghost(who) : inkAt(who, 1)) }));
  return pair(one("a", p.a, boxA), one("b", p.b, boxB));
}

/** Paired weekday bars: each weekday holds A's bar then B's, each stacked from its days on one scale. */
export function pairedWeekdays(p: Pair, box: Box): Target[] {
  const sums = (r: Recap) => {
    const out = new Array<number>(7).fill(0);
    for (const d of r.calendar) out[d.weekday]! += d.count;
    return out;
  };
  const max = Math.max(1, ...sums(p.a), ...sums(p.b));
  const pitch = box.w / 7;
  const barW = Math.min(pitch * 0.34, 52);
  const gap = Math.max(2, barW * 0.16);
  const base = box.y + box.h;
  const bars = (r: Recap, who: Person): Target[] => {
    const filled = new Array<number>(7).fill(0);
    const dx = (who === "a" ? -1 : 1) * (barW / 2 + gap / 2);
    return r.calendar.map((d) => {
      const x = box.x + pitch * (d.weekday + 0.5) + dx;
      if (d.count === 0) return { x, y: base, w: barW, h: 0, tone: { ghost: true }, hold: true };
      const full = (d.count / max) * box.h;
      const seam = Math.min(0.6, full * 0.2);
      const top = base - filled[d.weekday]! - full;
      filled[d.weekday]! += full;
      return { x, y: top + full / 2, w: barW, h: Math.max(0.4, full - seam), radius: 1, ...inkAt(who, INK[2]) };
    });
  };
  return pair(bars(p.a, "a"), bars(p.b, "b"));
}

/** The language of each day in a waffle, in block order. Mirrors layout.waffle's largest-remainder split. */
function owners(r: Recap): number[] {
  const n = r.calendar.length;
  const counts = r.languages.length ? shares(r.languages.map((l) => l.share), n) : [];
  const owner: number[] = [];
  counts.forEach((c, li) => {
    for (let k = 0; k < c; k++) owner.push(li);
  });
  return owner;
}

/** Two waffles. Languages both people used are in full colour; the rest sit at 0.4 alpha. */
export function waffles(p: Pair, boxA: Box, boxB: Box, shared: ReadonlySet<string>): Target[] {
  const one = (r: Recap, box: Box): Target[] => {
    const owner = owners(r);
    return layout.waffle(r, box).map((t, i) => {
      const lang = r.languages[owner[i] ?? r.languages.length - 1];
      return { ...t, alpha: !lang || shared.has(lang.name) ? 1 : 0.4 };
    });
  };
  return pair(one(p.a, boxA), one(p.b, boxB));
}

export interface BarRow {
  a: Box; // A's bar slot; the bar grows to the left from its right edge
  b: Box; // B's bar slot; the bar grows to the right from its left edge
}

/** How many cells a row's bar holds on one side, and their pitch. The larger side fills the slot. */
function runOf(box: Box, value: number, top: number, rows: number): { run: number; pitch: number; size: number } {
  const size = Math.max(2, Math.min(box.h * 0.7, 14));
  const pitch = size * 1.28;
  const cap = Math.max(1, Math.min(Math.floor(box.w / pitch), Math.floor(SLOTS / rows)));
  return { run: value <= 0 ? 0 : Math.max(1, Math.round((value / top) * cap)), pitch, size };
}

/** Scorecard bars from day cells: A grows left from the centre, B grows right. */
export function scoreBars(rows: BarRow[], values: Pick<ScoreRow, "a" | "b">[]): Target[] {
  const out = { a: [] as Target[], b: [] as Target[] };
  rows.forEach((row, ri) => {
    const v = values[ri];
    if (!v) return;
    const top = Math.max(v.a, v.b, 1);
    for (const who of ["a", "b"] as const) {
      const box = row[who];
      const { run, pitch, size } = runOf(box, v[who], top, rows.length);
      for (let j = 0; j < run; j++) {
        const x = who === "a" ? box.x + box.w - pitch * (j + 0.5) : box.x + pitch * (j + 0.5);
        out[who].push({ x, y: box.y + box.h / 2, w: size, h: size, ...inkAt(who, 1) });
      }
    }
  });
  return pair(out.a, out.b);
}

/** Where each person's run of cells ends, for the number that sits there. */
export function scoreEnds(rows: BarRow[], values: Pick<ScoreRow, "a" | "b">[]): { a: { x: number; y: number }; b: { x: number; y: number } }[] {
  return rows.map((row, ri) => {
    const v = values[ri] ?? { a: 0, b: 0 };
    const top = Math.max(v.a, v.b, 1);
    const ra = runOf(row.a, v.a, top, rows.length);
    const rb = runOf(row.b, v.b, top, rows.length);
    return {
      a: { x: row.a.x + row.a.w - ra.run * ra.pitch, y: row.a.y + row.a.h / 2 },
      b: { x: row.b.x + rb.run * rb.pitch, y: row.b.y + row.b.h / 2 },
    };
  });
}

/** Two rows of small squares for the loader: A over B. */
export function lines(boxA: Box, boxB: Box): Target[] {
  const row = (box: Box, who: Person): Target[] => {
    const pitch = box.w / SLOTS;
    const size = Math.max(1.2, Math.min(box.h, pitch * 0.8));
    return Array.from({ length: SLOTS }, (_, i) => ({ x: box.x + pitch * (i + 0.5), y: box.y + box.h / 2, w: size, h: size, radius: size * 0.24, ...inkAt(who, INK[1]) }));
  };
  return pair(row(boxA, "a"), row(boxB, "b"));
}
