// Layouts for the comparison. The compare field holds two years of cells:
// cells 0..365 are person A's days and cells 366..731 are person B's.
// A is ink; B is the highlight at the same four levels, so the two read as one scale.

import type { Recap } from "./api";
import type { Target } from "./field";
import * as layout from "./layouts";
import { INK, shares, type Box } from "./layouts";
import type { Pair, Person, ScoreRow } from "./compare-data";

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
export function calendarOf(who: Person, r: Recap, box: Box, lv: number[], enlarge?: string): Target[] {
  const zoom = enlarge ? (i: number) => (r.calendar[i]?.date === enlarge ? 1.7 : 1) : undefined;
  return layout.calendar(r, box, { zoom }).map((t, i) => ({ ...t, ...(r.calendar[i]?.date === enlarge ? inkAt(who, 1) : paint(who, lv[i] ?? 0)) }));
}

/** Two calendars, A in one box and B in another, on one scale. */
export function calendars(p: Pair, lv: { a: number[]; b: number[] }, boxA: Box, boxB: Box): Target[] {
  return pair(calendarOf("a", p.a, boxA, lv.a), calendarOf("b", p.b, boxB, lv.b));
}

/** Two calendars side by side with each person's busiest day enlarged: the flat form of "in depth". */
export function sideBySide(p: Pair, lv: { a: number[]; b: number[] }, boxA: Box, boxB: Box): Target[] {
  return pair(calendarOf("a", p.a, boxA, lv.a, p.a.busiest_day?.date), calendarOf("b", p.b, boxB, lv.b, p.b.busiest_day?.date));
}

/** Mirrored waveforms: A grows up from the axis, B grows down, both on one height scale. */
export function mirror(p: Pair, box: Box): Target[] {
  const n = Math.max(p.a.calendar.length, p.b.calendar.length);
  const pitch = box.w / n;
  const max = Math.max(1, ...p.a.calendar.map((d) => d.count), ...p.b.calendar.map((d) => d.count));
  const mid = box.y + box.h / 2;
  const half = Math.max(4, box.h / 2 - 2);
  const bars = (r: Recap, who: Person): Target[] =>
    r.calendar.map((d, i) => {
      const level = Math.sqrt(d.count / max);
      const height = d.count === 0 ? 2 : 3 + level * (half - 3);
      return {
        x: box.x + pitch * (i + 0.5),
        y: who === "a" ? mid - 2 - height / 2 : mid + 2 + height / 2,
        w: Math.max(0.8, pitch * 0.62),
        h: height,
        radius: Math.max(0.4, pitch * 0.3),
        ...(d.count === 0 ? ghost(who) : inkAt(who, 0.4 + 0.6 * level)),
      };
    });
  return pair(bars(p.a, "a"), bars(p.b, "b"));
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

/** Scorecard bars from day cells. Each row's larger side fills its slot; the other is in proportion. */
export function scoreBars(rows: BarRow[], values: Pick<ScoreRow, "a" | "b">[]): Target[] {
  const out = { a: [] as Target[], b: [] as Target[] };
  rows.forEach((row, ri) => {
    const v = values[ri];
    if (!v) return;
    const top = Math.max(v.a, v.b, 1);
    for (const who of ["a", "b"] as const) {
      const box = row[who];
      const size = Math.max(2, Math.min(box.h * 0.7, 14));
      const pitch = size * 1.28;
      const cap = Math.max(1, Math.min(Math.floor(box.w / pitch), Math.floor(SLOTS / rows.length)));
      const value = v[who];
      const run = value <= 0 ? 0 : Math.max(1, Math.round((value / top) * cap));
      for (let j = 0; j < run; j++) {
        const x = who === "a" ? box.x + box.w - pitch * (j + 0.5) : box.x + pitch * (j + 0.5);
        out[who].push({ x, y: box.y + box.h / 2, w: size, h: size, ...inkAt(who, 1) });
      }
    }
  });
  return pair(out.a, out.b);
}

/** Two rows of ticks for the loader: A over B. */
export function lines(boxA: Box, boxB: Box): Target[] {
  const row = (box: Box, who: Person) => layout.line(SLOTS, box).map((t) => ({ ...t, ...inkAt(who, INK[1]) }));
  return pair(row(boxA, "a"), row(boxB, "b"));
}
