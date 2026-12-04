// Layouts: where each day of the year goes in each scene. Pure functions of the
// recap and the boxes a scene reserved for the field, in viewport pixels. The
// geometry functions (calendarGeom, stack, repoRuns) are also what the DOM labels
// read, so a label always sits at the real coordinates of its cell or bar.

import type { Day, Recap } from "./api";
import { DEFAULT_VIEW, project, type Target, type Tone, type View } from "./field";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Year = Pick<Recap, "calendar">;

/** Ink alpha for each quartile of active days. */
export const INK = [0.3, 0.52, 0.76, 1] as const;

/** Largest grid pitch on screen, so a cell is at most about 18px. */
const MAX_PITCH = 22;

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** A year of empty days, for screens drawn before any data arrives. */
export function blankYear(year: number): Year {
  const calendar: Day[] = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
    calendar.push({ date: d.toISOString().slice(0, 10), count: 0, weekday: d.getUTCDay() });
  }
  return { calendar };
}

/** Quartile level of each day among active days. 0 means no contributions, 1 to 4 otherwise. */
export function levels(y: Year): number[] {
  const active = y.calendar.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
  const at = (p: number) => active[Math.min(active.length - 1, Math.floor(p * active.length))] ?? 0;
  const cuts = [at(0.25), at(0.5), at(0.75)];
  return y.calendar.map((d) => (d.count === 0 ? 0 : 1 + cuts.filter((c) => d.count > c).length));
}

const levelTone = (level: number): Tone => (level === 0 ? { ghost: true } : { ink: INK[level - 1]! });

export interface CalendarGeom {
  pitch: number;
  size: number;
  /** True when the weeks run down the box, for a tall narrow slot. */
  portrait: boolean;
  /** Centre of day i. */
  at(i: number): { x: number; y: number };
  /** The rectangle the grid covers. */
  bounds: Box;
}

/** Where each day of the calendar sits: 53 weeks by 7 days, centred in the box. */
export function calendarGeom(y: Year, box: Box): CalendarGeom {
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const portrait = box.h > box.w * 1.15;
  const cols = portrait ? 7 : weeks;
  const rows = portrait ? weeks : 7;
  const pitch = Math.max(1, Math.min(box.w / cols, box.h / rows, MAX_PITCH));
  const left = box.x + (box.w - pitch * cols) / 2;
  const top = box.y + (box.h - pitch * rows) / 2;
  return {
    pitch,
    size: pitch * 0.8,
    portrait,
    at(i) {
      const idx = i + first;
      const week = Math.floor(idx / 7);
      const day = idx % 7;
      return portrait
        ? { x: left + (day + 0.5) * pitch, y: top + (week + 0.5) * pitch }
        : { x: left + (week + 0.5) * pitch, y: top + (day + 0.5) * pitch };
    },
    bounds: { x: left, y: top, w: pitch * cols, h: pitch * rows },
  };
}

export function calendar(y: Year, box: Box, opts: { tone?: (i: number, level: number) => Tone; zoom?: (i: number) => number } = {}): Target[] {
  const g = calendarGeom(y, box);
  const lv = levels(y);
  return y.calendar.map((_, i) => {
    const zoom = opts.zoom?.(i) ?? 1;
    return {
      ...g.at(i),
      w: g.size * zoom,
      h: g.size * zoom,
      tone: opts.tone ? opts.tone(i, lv[i]!) : levelTone(lv[i]!),
      z: zoom > 1 ? 2 : 0,
    };
  });
}

/** The year as a waveform: one bar per day, height √(count / max). */
export function waveform(y: Year, box: Box, alpha = 1): Target[] {
  const n = y.calendar.length;
  const pitch = box.w / n;
  const max = Math.max(1, ...y.calendar.map((d) => d.count));
  const mid = box.y + box.h / 2;
  return y.calendar.map((d, i) => {
    const level = Math.sqrt(d.count / max);
    return {
      x: box.x + pitch * (i + 0.5),
      y: mid,
      w: Math.max(0.8, pitch * 0.62),
      h: d.count === 0 ? 2 : 3 + level * (box.h - 3),
      radius: Math.max(0.4, pitch * 0.3),
      alpha,
      tone: d.count === 0 ? { ghost: true } : { ink: 0.4 + 0.6 * level },
    };
  });
}

export interface Column {
  /** Centre x of the bar. */
  x: number;
  /** y of the bar's top edge. */
  top: number;
  total: number;
}

export interface Stack {
  targets: Target[];
  columns: Column[];
  base: number;
}

/** Room above the tallest bar for its total. */
const LABEL_ROOM = 30;
const BAR_MAX = 48;
const MIN_SEGMENT = 2;

/**
 * Stacked bars built from days. Each column builds bottom-up in day order and is as
 * tall as its group's total. A day under 2px merges into its neighbour: the merged
 * day's cell flies to the same place and fades. Empty days fade where they are.
 */
export function stack(y: Year, box: Box, groups: number, groupOf: (day: Day) => number, best: number): Stack {
  const sums = new Array<number>(groups).fill(0);
  for (const d of y.calendar) sums[groupOf(d)]! += d.count;
  const max = Math.max(1, ...sums);
  const room = Math.max(10, box.h - LABEL_ROOM);
  const unit = room / max;
  const pitch = box.w / groups;
  const barW = Math.min(pitch * 0.56, BAR_MAX);
  const base = box.y + box.h;
  const targets: Target[] = y.calendar.map((d) => ({ x: box.x + pitch * (groupOf(d) + 0.5), y: base, w: barW, h: 0, tone: { ghost: true }, hold: true }));

  for (let g = 0; g < groups; g++) {
    const x = box.x + pitch * (g + 0.5);
    const tone: Tone = g === best ? { hl: true } : { ink: INK[2] };
    type Seg = { days: number[]; h: number };
    const segs: Seg[] = [];
    let cur: Seg = { days: [], h: 0 };
    y.calendar.forEach((d, i) => {
      if (groupOf(d) !== g || d.count === 0) return;
      cur.days.push(i);
      cur.h += d.count * unit;
      if (cur.h >= MIN_SEGMENT) {
        segs.push(cur);
        cur = { days: [], h: 0 };
      }
    });
    if (cur.days.length) {
      const last = segs[segs.length - 1];
      if (last) {
        last.days.push(...cur.days);
        last.h += cur.h;
      } else segs.push(cur);
    }
    let floor = base;
    segs.forEach((seg, k) => {
      const topmost = k === segs.length - 1;
      const drawn = topmost ? seg.h : Math.max(0.5, seg.h - 1); // 1px gap between segments
      const yTop = floor - seg.h;
      seg.days.forEach((i, j) => {
        targets[i] = {
          x,
          y: yTop + drawn / 2,
          w: barW,
          h: drawn,
          radius: 0,
          top: topmost ? Math.min(4, drawn / 2) : 0,
          tone,
          alpha: j === 0 ? 1 : 0,
        };
      });
      floor -= seg.h;
    });
  }
  const columns = sums.map((total, g) => ({ x: box.x + pitch * (g + 0.5), top: base - total * unit, total }));
  return { targets, columns, base };
}

export const argmax = (xs: number[]): number => (xs.length ? xs.indexOf(Math.max(...xs)) : 0);

export const weekdayStack = (r: Recap, box: Box): Stack => stack(r, box, 7, (d) => d.weekday, argmax(r.weekdays));
export const monthStack = (r: Recap, box: Box): Stack => stack(r, box, 12, (d) => Number(d.date.slice(5, 7)) - 1, argmax(r.months));

/** The calendar with the longest streak in full ink and the busiest day lit and enlarged. */
export function streak(r: Recap, box: Box): Target[] {
  const s = r.longest_streak;
  const busy = r.busiest_day?.date;
  return calendar(r, box, {
    tone: (i) => {
      const date = r.calendar[i]!.date;
      if (date === busy) return { hl: true };
      if (s.start && s.end && date >= s.start && date <= s.end) return { ink: 1 };
      return { ghost: true };
    },
    zoom: (i) => (r.calendar[i]!.date === busy ? 1.7 : 1),
  });
}

/** Whole-number language counts that sum to `total`, by largest remainder. */
export function shares(parts: number[], total: number): number[] {
  const sum = parts.reduce((a, b) => a + b, 0) || 1;
  const raw = parts.map((p) => (p / sum) * total);
  const counts = raw.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  raw
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left-- > 0) counts[i]! += 1;
    });
  return counts;
}

/** A waffle: the days regroup into solid blocks of language colour, column by column. */
export function waffle(r: Recap, box: Box): Target[] {
  return waffleLayout(r, box).targets;
}

/** Where each language's block is: its centre x and the bottom of the whole waffle. */
export function waffleLabels(r: Recap, box: Box): { x: number; bottom: number }[] {
  const { targets, owner, bottom } = waffleLayout(r, box);
  return r.languages.map((_, li) => {
    const xs = targets.filter((_, i) => owner[i] === li).map((t) => t.x);
    return { x: xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : box.x, bottom };
  });
}

function waffleLayout(r: Recap, box: Box): { targets: Target[]; owner: number[]; bottom: number } {
  const n = r.calendar.length;
  const langs = r.languages;
  const counts = langs.length ? shares(langs.map((l) => l.share), n) : [];
  const owner: number[] = [];
  counts.forEach((c, li) => {
    for (let k = 0; k < c; k++) owner.push(li);
  });
  // The grid shape that gives the largest cells for this box, up to the cell cap.
  let rows = 1;
  let best = 0;
  for (let k = 1; k <= n; k++) {
    const p = Math.min(box.w / Math.ceil(n / k), box.h / k, MAX_PITCH);
    if (p > best + 0.01) {
      best = p;
      rows = k;
    }
  }
  const cols = Math.ceil(n / rows);
  const pitch = Math.max(1, best);
  const ox = box.x + (box.w - pitch * cols) / 2 + pitch / 2;
  const oy = box.y + (box.h - pitch * rows) / 2 + pitch / 2;
  const targets = r.calendar.map((_, i): Target => {
    const color = langs[owner[i] ?? langs.length - 1]?.color;
    return {
      x: ox + Math.floor(i / rows) * pitch,
      y: oy + (i % rows) * pitch,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone: color ? { hex: color } : { ghost: true },
    };
  });
  return { targets, owner, bottom: oy + (rows - 0.5) * pitch };
}

export interface RepoRun {
  /** Centre y of the row. */
  y: number;
  /** Where the run of cells ends; the commit count sits just after it. */
  end: number;
}

const COUNT_ROOM = 72;

/** One run of day cells per repository, longest for the most commits. */
export function repoRuns(r: Recap, rows: Box[]): (RepoRun & { x0: number; size: number; pitch: number; cells: number })[] {
  const max = Math.max(1, ...r.top_repos.map((repo) => repo.commits));
  const out: (RepoRun & { x0: number; size: number; pitch: number; cells: number })[] = [];
  r.top_repos.forEach((repo, ri) => {
    const row = rows[ri];
    if (!row) return;
    const size = Math.max(2, Math.min(row.h * 0.7, 14));
    const pitch = size * 1.28;
    const cap = Math.max(1, Math.floor(Math.max(pitch, row.w - COUNT_ROOM) / pitch));
    const cells = Math.max(1, Math.round((repo.commits / max) * cap));
    out.push({ x0: row.x, y: row.y + row.h / 2, size, pitch, cells, end: row.x + cells * pitch });
  });
  return out;
}

/** Horizontal bars, one per repository, each a run of day cells. Spare cells fade. */
export function repoBars(r: Recap, rows: Box[]): Target[] {
  const out: Target[] = r.calendar.map(() => ({ x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true }));
  let next = 0;
  repoRuns(r, rows).forEach((run, ri) => {
    const repo = r.top_repos[ri]!;
    const tone: Tone = repo.color ? { hex: repo.color } : { ink: INK[2] };
    for (let j = 0; j < run.cells && next < out.length; j++, next++) {
      out[next] = { x: run.x0 + run.pitch * (j + 0.5), y: run.y, w: run.size, h: run.size, tone };
    }
  });
  return out;
}

/** The year as a ring, January at the top, clockwise. Busier days lift outward. */
export function ring(y: Year, box: Box): Target[] {
  const n = y.calendar.length;
  const m = Math.min(box.w, box.h);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const inner = m * 0.38;
  const lift = m * 0.028;
  const width = Math.max(1, ((Math.PI * 2 * inner) / n) * 0.7);
  const lv = levels(y);
  return y.calendar.map((_, i) => {
    const a = (i / n) * Math.PI * 2;
    const len = 3 + lv[i]! * lift;
    const rc = inner + len / 2;
    return {
      x: cx + Math.sin(a) * rc,
      y: cy - Math.cos(a) * rc,
      w: width,
      h: len,
      rot: a,
      radius: width / 2,
      tone: levelTone(lv[i]!),
    };
  });
}

/** One row of ticks, for the loader. */
export function line(n: number, box: Box): Target[] {
  const pitch = box.w / n;
  return Array.from({ length: n }, (_, i) => ({
    x: box.x + pitch * (i + 0.5),
    y: box.y + box.h / 2,
    w: Math.max(0.8, pitch * 0.62),
    h: Math.min(box.h, 18),
    radius: 0.5,
    tone: { ink: INK[1] } as Tone,
  }));
}

/** Tallest column, in grid pitches. */
const DEPTH_RISE = 8;

/**
 * The year as columns on a tilted ground plane. Each day stands on its calendar cell
 * and is as tall as √(count / max); the busiest day is lit. `max` lets two years share
 * one height scale. The pitch is chosen so the default view fills the box.
 */
export function depthTargets(y: Year & { busiest_day?: Day | null }, box: Box, opts: { max?: number; view?: View } = {}): Target[] {
  const view = opts.view ?? DEFAULT_VIEW;
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const max = Math.max(1, opts.max ?? Math.max(...y.calendar.map((d) => d.count)));
  // In a tall narrow box the weeks run along the depth axis so the year fills it.
  const portrait = box.h > box.w * 1.15;
  const across = portrait ? 7 : weeks;
  const deep = portrait ? weeks : 7;
  // Everything scales with the pitch, so measure the projected extent at pitch 1 and divide.
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const gx of [-across / 2, across / 2]) {
    for (const gy of [-deep / 2, deep / 2]) {
      for (const gz of [0, DEPTH_RISE]) {
        const [px, py] = project(view, gx, gy, gz);
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
    }
  }
  const pitch = Math.max(1, Math.min(box.w / (x1 - x0), box.h / (y1 - y0), 30));
  const cx = box.x + box.w / 2 - ((x0 + x1) / 2) * pitch;
  const cy = box.y + box.h / 2 - ((y0 + y1) / 2) * pitch;
  const busy = y.busiest_day?.date;
  return y.calendar.map((d, i) => {
    const idx = i + first;
    const week = Math.floor(idx / 7);
    const day = idx % 7;
    const gx = ((portrait ? day : week) + 0.5 - across / 2) * pitch;
    const gy = ((portrait ? week : day) + 0.5 - deep / 2) * pitch;
    const tone: Tone = d.count === 0 ? { ghost: true } : d.date === busy ? { hl: true } : { ink: 1 };
    const [px, py] = project(view, gx, gy, 0);
    return {
      x: cx + px,
      y: cy + py,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone,
      depth: { gx, gy, s: pitch * 0.8, ht: Math.sqrt(d.count / max) * DEPTH_RISE * pitch, cx, cy },
    };
  });
}
