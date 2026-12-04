// The year as bars: stacked columns of days by weekday or month, and one run of days per repository.

import type { Day, Recap } from "../../data/api";
import type { Target, Tone } from "../field";
import { INK, argmax, type Box, type Year } from "./geometry";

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

export const weekdayStack = (r: Recap, box: Box): Stack => stack(r, box, 7, (d) => d.weekday, argmax(r.weekdays));
export const monthStack = (r: Recap, box: Box): Stack => stack(r, box, 12, (d) => Number(d.date.slice(5, 7)) - 1, argmax(r.months));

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
