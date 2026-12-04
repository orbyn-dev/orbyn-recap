// The year regrouped into grids: language waffle, sorted days, unit squares, the loader's row and the face.

import type { Recap } from "../../data/api";
import type { Target, Tone } from "../field";
import { INK, levelTone, levels, maxPitch, type Box, type Year } from "./geometry";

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
