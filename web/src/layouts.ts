// Layouts: where each day of the year goes in each scene. Pure functions of the
// recap and the boxes a scene reserved for the field, in viewport pixels.

import type { Day, Recap } from "./api";
import type { Target, Tone } from "./field";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Year = Pick<Recap, "calendar">;

/** Ink alpha for each quartile of active days. */
export const INK = [0.3, 0.52, 0.76, 1] as const;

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

/** The calendar: 53 weeks by 7 days, centred in the box. */
export function calendar(
  y: Year,
  box: Box,
  opts: { tone?: (i: number, level: number) => Tone; zoom?: (i: number) => number } = {},
): Target[] {
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const pitch = Math.max(1, Math.min(box.w / weeks, box.h / 7));
  const size = pitch * 0.8;
  const ox = box.x + (box.w - pitch * weeks) / 2 + pitch / 2;
  const oy = box.y + (box.h - pitch * 7) / 2 + pitch / 2;
  const lv = levels(y);
  return y.calendar.map((_, i) => {
    const idx = i + first;
    const zoom = opts.zoom?.(i) ?? 1;
    return {
      x: ox + Math.floor(idx / 7) * pitch,
      y: oy + (idx % 7) * pitch,
      w: size * zoom,
      h: size * zoom,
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

/**
 * Stacked bars built from days. Every day sits in its group's column and is as tall
 * as its share of the busiest column, so a column's height is its group's total.
 * Empty days fade where they are.
 */
function stacked(y: Year, box: Box, groups: number, groupOf: (day: Day) => number, best: number): Target[] {
  const sums = new Array<number>(groups).fill(0);
  for (const d of y.calendar) sums[groupOf(d)]! += d.count;
  const max = Math.max(1, ...sums);
  const pitch = box.w / groups;
  const barW = Math.min(pitch * 0.56, 96);
  const base = box.y + box.h;
  const filled = new Array<number>(groups).fill(0);
  return y.calendar.map((d) => {
    const g = groupOf(d);
    const x = box.x + pitch * (g + 0.5);
    if (d.count === 0) return { x, y: base, w: barW, h: 0, tone: { ghost: true }, hold: true };
    const full = (d.count / max) * box.h;
    const gap = Math.min(0.6, full * 0.2);
    const top = base - filled[g]! - full;
    filled[g]! += full;
    return {
      x,
      y: top + full / 2,
      w: barW,
      h: Math.max(0.4, full - gap),
      radius: 1,
      tone: g === best ? { hl: true } : { ink: INK[2] },
    };
  });
}

export const argmax = (xs: number[]): number => (xs.length ? xs.indexOf(Math.max(...xs)) : 0);

export function weekdays(r: Recap, box: Box): Target[] {
  return stacked(r, box, 7, (d) => d.weekday, argmax(r.weekdays));
}

export function months(r: Recap, box: Box): Target[] {
  return stacked(r, box, 12, (d) => Number(d.date.slice(5, 7)) - 1, argmax(r.months));
}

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
  const n = r.calendar.length;
  const langs = r.languages;
  const counts = langs.length ? shares(langs.map((l) => l.share), n) : [];
  const owner: number[] = [];
  counts.forEach((c, li) => {
    for (let k = 0; k < c; k++) owner.push(li);
  });
  // The grid shape that gives the largest cells for this box.
  let rows = 1;
  let best = 0;
  for (let k = 1; k <= n; k++) {
    const p = Math.min(box.w / Math.ceil(n / k), box.h / k);
    if (p > best) {
      best = p;
      rows = k;
    }
  }
  const cols = Math.ceil(n / rows);
  const pitch = Math.max(1, best);
  const ox = box.x + (box.w - pitch * cols) / 2 + pitch / 2;
  const oy = box.y + (box.h - pitch * rows) / 2 + pitch / 2;
  return r.calendar.map((_, i) => {
    const color = langs[owner[i] ?? langs.length - 1]?.color;
    return {
      x: ox + Math.floor(i / rows) * pitch,
      y: oy + (i % rows) * pitch,
      w: pitch * 0.8,
      h: pitch * 0.8,
      tone: color ? { hex: color } : { ghost: true },
    };
  });
}

/** Horizontal bars, one per repository, each a run of day cells. Spare cells fade. */
export function repoBars(r: Recap, rows: Box[]): Target[] {
  const out: Target[] = r.calendar.map(() => ({ x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true }));
  const max = Math.max(1, ...r.top_repos.map((repo) => repo.commits));
  let next = 0;
  r.top_repos.forEach((repo, ri) => {
    const row = rows[ri];
    if (!row) return;
    const size = Math.max(2, Math.min(row.h * 0.7, 14));
    const pitch = size * 1.28;
    const cap = Math.max(1, Math.floor(row.w / pitch));
    const run = Math.max(1, Math.round((repo.commits / max) * cap));
    const tone: Tone = repo.color ? { hex: repo.color } : { ink: INK[2] };
    for (let j = 0; j < run && next < out.length; j++, next++) {
      out[next] = { x: row.x + pitch * (j + 0.5), y: row.y + row.h / 2, w: size, h: size, tone };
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
  const inner = m * 0.34;
  const lift = m * 0.035;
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
