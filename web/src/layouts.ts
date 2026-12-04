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

/** Largest cell on screen: 28px on desktop, 14px on phones. A drawn cell is 0.8 of its pitch. */
export const maxPitch = (): number => (window.matchMedia("(max-width: 640px)").matches ? 14 : 28) / 0.8;

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** Where an element sits ignoring transforms, so a row still rising in is measured where it will rest. */
export function layoutBox(el: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent: Element | null = node.offsetParent;
    if (parent) {
      x += parent.clientLeft;
      y += parent.clientTop;
    }
    node = parent as HTMLElement | null;
  }
  return { x: x - window.scrollX, y: y - window.scrollY, w: el.offsetWidth, h: el.offsetHeight };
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
  /** True when the year is drawn as two stacked half-years (phones, on screen only). */
  halves: boolean;
  /** Centre of day i. */
  at(i: number): { x: number; y: number };
  /** The rectangle the grid covers, labels of the half-years included. */
  bounds: Box;
  /** Half-year labels, as offsets from the box's top left. Empty unless drawn in halves. */
  labels: { text: string; dx: number; dy: number }[];
  /** Where each half's cells start, as the top of its first row. Empty unless drawn in halves. */
  rowTops: number[];
}

export const onPhone = (): boolean => window.matchMedia("(max-width: 640px)").matches;

/** Room above each half-year for its label. */
const HALF_LABEL = 22;

/** Index of the first day of July, where the second half-year starts. */
const halfStart = (y: Year): number => {
  const i = y.calendar.findIndex((d) => d.date.slice(5, 7) >= "07");
  return i < 0 ? y.calendar.length : i;
};

/** Columns of the two half-years: January to June and July to December, 7 rows each. */
function halfColumns(y: Year): { cols: number; h2: number; dow: [number, number] } {
  const h2 = halfStart(y);
  const dow: [number, number] = [y.calendar[0]?.weekday ?? 0, y.calendar[h2]?.weekday ?? 0];
  const cols = Math.max(Math.ceil((h2 + dow[0]) / 7), Math.ceil((y.calendar.length - h2 + dow[1]) / 7), 1);
  return { cols, h2, dow };
}

/** The pitch two stacked half-years get in a room: 27 columns across, 15 cells and two label rows down. */
const halvesPitch = (y: Year, room: { w: number; h: number }) => Math.max(1, Math.min(room.w / halfColumns(y).cols, (room.h - 2 * HALF_LABEL) / 15, maxPitch()));

/**
 * Where each day of the calendar sits: 53 weeks by 7 days, centred in the box. With `halves` (the
 * phone layout) the year is two stacked half-years, each 27 weeks by 7 days, one cell apart.
 */
export function calendarGeom(y: Year, box: Box, opts: { halves?: boolean } = {}): CalendarGeom {
  if (opts.halves) {
    const { cols, h2, dow } = halfColumns(y);
    const pitch = halvesPitch(y, box);
    const w = pitch * cols;
    const h = 2 * (HALF_LABEL + 7 * pitch) + pitch;
    const left = box.x + (box.w - w) / 2;
    const top = box.y + (box.h - h) / 2;
    const rowTops = [top + HALF_LABEL, top + HALF_LABEL + 7 * pitch + pitch + HALF_LABEL];
    return {
      pitch,
      size: pitch * 0.8,
      portrait: false,
      halves: true,
      at(i) {
        const half = i >= h2 ? 1 : 0;
        const idx = half ? i - h2 + dow[1] : i + dow[0];
        return { x: left + (Math.floor(idx / 7) + 0.5) * pitch, y: rowTops[half]! + ((idx % 7) + 0.5) * pitch };
      },
      bounds: { x: left, y: top, w, h },
      labels: [
        { text: "Jan", dx: left - box.x, dy: top - box.y },
        { text: "Jul", dx: left - box.x, dy: rowTops[1]! - HALF_LABEL - box.y },
      ],
      rowTops,
    };
  }
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const portrait = box.h > box.w * 1.15;
  const cols = portrait ? 7 : weeks;
  const rows = portrait ? weeks : 7;
  const pitch = Math.max(1, Math.min(box.w / cols, box.h / rows, maxPitch()));
  const left = box.x + (box.w - pitch * cols) / 2;
  const top = box.y + (box.h - pitch * rows) / 2;
  return {
    pitch,
    size: pitch * 0.8,
    portrait,
    halves: false,
    at(i) {
      const idx = i + first;
      const week = Math.floor(idx / 7);
      const day = idx % 7;
      return portrait
        ? { x: left + (day + 0.5) * pitch, y: top + (week + 0.5) * pitch }
        : { x: left + (week + 0.5) * pitch, y: top + (day + 0.5) * pitch };
    },
    bounds: { x: left, y: top, w: pitch * cols, h: pitch * rows },
    labels: [],
    rowTops: [],
  };
}

/** The size the calendar draws at in a room: its natural size, never stretched to fill. */
export function calendarSize(y: Year, room: { w: number; h: number }, halves = false): { w: number; h: number } {
  if (halves) {
    const pitch = halvesPitch(y, room);
    return { w: pitch * halfColumns(y).cols, h: 2 * (HALF_LABEL + 7 * pitch) + pitch };
  }
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const portrait = room.h > room.w * 1.15;
  const cols = portrait ? 7 : weeks;
  const rows = portrait ? weeks : 7;
  const pitch = Math.max(1, Math.min(room.w / cols, room.h / rows, maxPitch()));
  return { w: pitch * cols, h: pitch * rows };
}

export function calendar(y: Year, box: Box, opts: { tone?: (i: number, level: number) => Tone; zoom?: (i: number) => number; halves?: boolean } = {}): Target[] {
  const g = calendarGeom(y, box, { halves: opts.halves });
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

export interface MonthBlock {
  /** Top-left of the block, where its label sits. */
  x: number;
  y: number;
  month: number;
}

/** Room above each month's grid for its name. */
const MONTH_LABEL = 24;

/** The month grids' geometry in a room: one cell of gap between groups, the pitch the room allows up to the cell cap. */
/** The width a three-letter month name needs above its grid. */
export const MONTH_NAME_W = 30;

export function monthMetrics(room: { w: number; h: number }) {
  const cols = window.matchMedia("(max-width: 640px)").matches ? 3 : 6;
  const rows = 12 / cols;
  const at = (band: number) => Math.max(1, Math.min(room.w / (8 * cols - 1), (room.h - rows * band) / (7 * rows - 1), maxPitch()));
  // A month narrower than its name drops the names and gives their rows to the squares.
  let band = MONTH_LABEL;
  let pitch = at(band);
  if (7 * pitch < MONTH_NAME_W) {
    band = 0;
    pitch = at(0);
  }
  const gap = pitch;
  return { cols, rows, pitch, gap, band, labels: band > 0, totalW: cols * 7 * pitch + (cols - 1) * gap, totalH: rows * (band + 6 * pitch) + (rows - 1) * gap };
}

/**
 * Twelve month grids like a wall calendar: 6×2 in a wide box, 3×4 in a narrow one.
 * Each month is a 7-column grid of its days, so a day keeps its weekday column.
 */
export function monthGrids(y: Year, box: Box): { targets: Target[]; blocks: MonthBlock[]; labels: boolean } {
  const { cols, pitch, gap, band, labels, totalW, totalH } = monthMetrics(box);
  const gridW = pitch * 7;
  const ox = box.x + (box.w - totalW) / 2;
  const oy = box.y + (box.h - totalH) / 2;
  const blocks: MonthBlock[] = Array.from({ length: 12 }, (_, m) => ({
    x: ox + (m % cols) * (gridW + gap),
    y: oy + Math.floor(m / cols) * (band + pitch * 6 + gap),
    month: m,
  }));
  const firstDow = new Array<number>(12).fill(0);
  const seen = new Set<number>();
  for (const d of y.calendar) {
    const m = Number(d.date.slice(5, 7)) - 1;
    if (!seen.has(m)) {
      seen.add(m);
      firstDow[m] = d.weekday;
    }
  }
  const lv = levels(y);
  const targets = y.calendar.map((d, i): Target => {
    const m = Number(d.date.slice(5, 7)) - 1;
    const idx = firstDow[m]! + Number(d.date.slice(8, 10)) - 1;
    const b = blocks[m]!;
    return {
      x: b.x + (idx % 7 + 0.5) * pitch,
      y: b.y + band + (Math.floor(idx / 7) + 0.5) * pitch,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone: levelTone(lv[i]!),
    };
  });
  return { targets, blocks, labels };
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
      if (cur.h >= MIN_SEGMENT && i % 7 === 6) {  // a seam only at each week boundary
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
      const drawn = topmost ? seg.h : Math.max(0.5, seg.h - 0.5); // a hairline between segments: one solid bar first, days on a close look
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
export function streak(r: Recap, box: Box, halves = false): Target[] {
  const s = r.longest_streak;
  const busy = r.busiest_day?.date;
  return calendar(r, box, {
    halves,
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
    const p = Math.min(box.w / Math.ceil(n / k), box.h / k, maxPitch());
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

/**
 * Every day of the year sorted from busiest to quietest in one square grid, read left
 * to right and top to bottom. The busiest day is lit; empty days end the grid as ghosts.
 */
export function sorted(y: Year, box: Box): Target[] {
  const n = y.calendar.length;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const pitch = Math.max(1, Math.min(box.w / cols, box.h / rows, maxPitch()));
  const ox = box.x + (box.w - pitch * cols) / 2 + pitch / 2;
  const oy = box.y + (box.h - pitch * rows) / 2 + pitch / 2;
  const rank = y.calendar.map((_, i) => i).sort((a, b) => y.calendar[b]!.count - y.calendar[a]!.count || a - b);
  const lv = levels(y);
  const out = new Array<Target>(n);
  rank.forEach((day, k) => {
    out[day] = {
      x: ox + (k % cols) * pitch,
      y: oy + Math.floor(k / cols) * pitch,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone: k === 0 && y.calendar[day]!.count > 0 ? { hl: true } : levelTone(lv[day]!),
    };
  });
  return out;
}

const UNITS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

/**
 * Square unit grids on one shared unit: each count is drawn as that many squares of
 * `unit`. The unit is the smallest that fits every grid into the field's cells and its
 * boxes at a readable size. Spare cells fade.
 */
export function unitGrids(counts: number[], boxes: Box[], cells: number): { targets: Target[]; unit: number; pitch: number; rows: number } {
  const max = Math.max(1, ...counts);
  const fit = (unit: number) => {
    const per = counts.map((c) => Math.ceil(c / unit));
    const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, ...per))));
    const rows = Math.max(1, Math.ceil(Math.max(1, ...per) / cols));
    const pitch = Math.min(...boxes.map((b) => Math.min(b.w / cols, b.h / rows)), maxPitch());
    return { per, cols, pitch, total: per.reduce((a, b) => a + b, 0) };
  };
  const unit = UNITS.find((u) => {
    const f = fit(u);
    return f.total <= cells && (f.pitch >= 8 || Math.ceil(max / u) <= 1);
  }) ?? UNITS[UNITS.length - 1]!;
  const { per, cols, pitch } = fit(unit);
  const rows = Math.max(1, Math.ceil(Math.max(1, ...per) / cols));
  const targets: Target[] = Array.from({ length: cells }, () => ({ x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true }));
  let next = 0;
  per.forEach((k, g) => {
    const b = boxes[g]!;
    for (let j = 0; j < k && next < cells; j++, next++) {
      targets[next] = {
        x: b.x + (j % cols + 0.5) * pitch,
        y: b.y + (Math.floor(j / cols) + 0.5) * pitch,
        w: pitch * 0.8,
        h: pitch * 0.8,
        tone: { ink: INK[3] },
      };
    }
  });
  return { targets, unit, pitch, rows };
}

/** The loader: the year's cells in one row of squares, in as few rows as keep them visible. */
export function line(n: number, box: Box): Target[] {
  const minPitch = 3.5;
  const perRow = Math.max(1, Math.floor(box.w / minPitch));
  const rows = Math.ceil(n / perRow);
  const cols = Math.ceil(n / rows);
  const pitch = Math.min(box.w / cols, 12);
  const left = box.x + (box.w - pitch * cols) / 2;
  const top = box.y + (box.h - pitch * rows) / 2;
  return Array.from({ length: n }, (_, i) => ({
    x: left + ((i % cols) + 0.5) * pitch,
    y: top + (Math.floor(i / cols) + 0.5) * pitch,
    w: pitch * 0.72,
    h: pitch * 0.72,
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
  // Everything scales with the pitch. Measure the drawn year at pitch 1 (every column's base and top corners), then
  // centre that box in the slot and scale it so its longer side takes 90% of the slot.
  const days = y.calendar.map((d, i) => {
    const idx = i + first;
    const week = Math.floor(idx / 7);
    const day = idx % 7;
    return { gx: (portrait ? day : week) + 0.5 - across / 2, gy: (portrait ? week : day) + 0.5 - deep / 2, hr: Math.sqrt(d.count / max) * DEPTH_RISE };
  });
  const extent = (v: View) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const lift = Math.cos(v.pitch * Math.PI / 180);
    for (const d of days) {
      for (const [dx, dy] of [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]] as const) {
        const [px, py] = project(v, d.gx + dx, d.gy + dy, 0);
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py - d.hr * lift);
        y1 = Math.max(y1, py);
      }
    }
    return { x0, x1, y0, y1 };
  };
  const e0 = extent(view);
  const pitch = Math.max(1, Math.min((0.9 * box.w) / (e0.x1 - e0.x0), (0.9 * box.h) / (e0.y1 - e0.y0), 30));
  // Where the world origin sits so the drawn year's box is centred in the slot, for any view: it follows a drag.
  const memo = new Map<string, { cx: number; cy: number }>();
  const place = (v: View) => {
    const key = `${v.yaw.toFixed(2)},${v.pitch.toFixed(2)}`;
    let at = memo.get(key);
    if (!at) {
      const e = extent(v);
      at = { cx: box.x + box.w / 2 - ((e.x0 + e.x1) / 2) * pitch, cy: box.y + box.h / 2 - ((e.y0 + e.y1) / 2) * pitch };
      if (memo.size > 40) memo.clear();
      memo.set(key, at);
    }
    return at;
  };
  const { cx, cy } = place(view);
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
      depth: { gx, gy, s: pitch * 0.8, ht: Math.sqrt(d.count / max) * DEPTH_RISE * pitch, cx, cy, place },
    };
  });
}

/**
 * The person's face as a square grid of day cells, `n` across. `lv` is n×n ink levels; days
 * beyond n×n wait as ghosts in a row below. Spare cells never hide, so the count stays whole.
 */
export function portrait(lv: number[], n: number, box: Box, cells: number): Target[] {
  const pitch = Math.max(1, Math.min(box.w / n, box.h / (n + 1), maxPitch()));
  const ox = box.x + (box.w - pitch * n) / 2 + pitch / 2;
  const oy = box.y + (box.h - pitch * (n + 1)) / 2 + pitch / 2;
  return Array.from({ length: cells }, (_, k): Target => {
    const inGrid = k < n * n;
    return {
      x: ox + (inGrid ? k % n : k - n * n) * pitch,
      y: oy + (inGrid ? Math.floor(k / n) : n) * pitch,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone: inGrid ? levelTone(lv[k] ?? 0) : { ghost: true },
    };
  });
}
