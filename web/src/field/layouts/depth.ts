// The year as columns on a tilted ground plane.

import type { Day } from "../../data/api";
import { DEFAULT_VIEW, project, type Target, type Tone, type View } from "../field";
import type { Box, Year } from "./geometry";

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
