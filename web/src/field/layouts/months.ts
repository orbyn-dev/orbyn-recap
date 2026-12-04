// The year as twelve month grids, like a wall calendar.

import type { Target } from "../field";
import { levelTone, levels, maxPitch, type Box, type Year } from "./geometry";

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
