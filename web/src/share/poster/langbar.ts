// The language bar with its names: a flat bar, then each of the top four and "Other" as swatch, name and share.

import { rowsOf } from "../../field/lang-rows";
import type { Recap } from "../../data/api";
import { text, type G, type Pal } from "./draw";
import type { Block } from "./flow";
import type { Rect } from "./spec";

export function langBarBlock(r: Recap, size: number, cols: number, top = 4): Block {
  // The top few, then "Other" for everything else.
  const all = rowsOf(r);
  const rows = [...all.slice(0, top), ...(all.length > top ? [{ name: "Other", color: null, share: all.slice(top).reduce((a, x) => a + x.share, 0), state: "other" as const }] : [])];
  const barH = size * 0.6;
  const line = size * 1.7;
  return {
    h: rows.length ? barH + size * 0.9 + Math.ceil(rows.length / cols) * line : 0,
    draw(g: G, pal: Pal, at: Rect) {
      if (!rows.length) return;
      const total = rows.reduce((a, x) => a + x.share, 0) || 1;
      let x = at.x;
      for (const row of rows) {
        const w = (row.share / total) * at.w;
        g.fillStyle = row.color ?? pal.muted;
        g.fillRect(x, at.y, Math.max(0, w - 2), barH);
        x += w;
      }
      const top = at.y + barH + size * 1.5;
      rows.forEach((row, i) => {
        const cx = at.x + (i % cols) * (at.w / cols);
        const cy = top + Math.floor(i / cols) * line;
        const sw = size * 0.7;
        g.fillStyle = row.color ?? pal.muted;
        g.beginPath();
        g.roundRect(cx, cy - sw * 0.85, sw, sw, sw * 0.24);
        g.fill();
        text(g, pal, row.name, cx + sw + size * 0.4, cy, size, { color: pal.heading, max: at.w / cols - sw - size * 3.4 });
        text(g, pal, `${row.share > 0 && row.share < 1 ? "<1" : Math.round(row.share)}%`, cx + at.w / cols - size * 0.8, cy, size * 0.9, { align: "right", mono: true, weight: 400, color: pal.muted });
      });
    },
  };
}
