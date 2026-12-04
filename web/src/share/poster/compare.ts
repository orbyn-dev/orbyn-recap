// The two comparison templates, in the same four formats. Person A is ink and person B is the highlight.

import { fmt } from "../../ui/anim";
import { calendarOf } from "../../field/compare-layouts";
import { display, handle, scorecard, sharedLevels, type Pair, type Person } from "../../data/compare-data";
import { calendarHeight, drawAvatar, drawTargets, text, rgba, type Pal } from "./draw";
import { flow, paintPlaced, type Block } from "./flow";
import type { PairJob } from "./job";
import type { Plan } from "./templates";

const SIZES = {
  tall: { M: 80, avatar: 92, name: 64, stat: 46, label: 32, wordmark: 40 },
  square: { M: 72, avatar: 76, name: 54, stat: 40, label: 32, wordmark: 36 },
  wide: { M: 52, avatar: 60, name: 40, stat: 34, label: 32, wordmark: 32 },
};

const colourOf = (who: Person, pal: Pal, a = 1) => (who === "a" ? rgba(pal.ink, a) : rgba(pal.hl, a));

const head = (p: Pair, z: (typeof SIZES)["tall"]): Block => ({
  h: z.wordmark * 1.3,
  draw: (g, pal, at) => {
    text(g, pal, "Orbyn Recap", at.x, at.y + z.wordmark, z.wordmark);
    text(g, pal, String(p.a.year), at.x + at.w, at.y + z.wordmark, z.wordmark, { align: "right", mono: true, weight: 400, color: pal.muted });
  },
});

/** Both people: avatar, colour square, name and handle, one under the other. */
const people = (job: PairJob, z: (typeof SIZES)["tall"]): Block => {
  const gap = z.avatar * 0.28;
  return {
    h: z.avatar * 2 + gap,
    draw: (g, pal, at) =>
      (["a", "b"] as const).forEach((who, i) => {
        const r = who === "a" ? job.p.a : job.p.b;
        const y = at.y + i * (z.avatar + gap);
        drawAvatar(g, pal, r, job.imgs[i]!, at.x + z.avatar / 2, y + z.avatar / 2, z.avatar);
        const x = at.x + z.avatar + z.avatar * 0.3;
        g.fillStyle = colourOf(who, pal);
        g.beginPath();
        g.roundRect(x, y + z.avatar * 0.22, z.name * 0.4, z.name * 0.4, z.name * 0.1);
        g.fill();
        text(g, pal, display(r), x + z.name * 0.62, y + z.avatar * 0.46, z.name, { max: at.w - (x - at.x) - z.name * 0.62, track: -z.name * 0.03 });
        text(g, pal, handle(r), x, y + z.avatar * 0.46 + z.label * 1.6, z.label, { mono: true, weight: 400, color: pal.muted });
      }),
  };
};

/** Six rows: A's number, the row, B's number, and a run of cells to each side. */
const rows = (p: Pair, z: (typeof SIZES)["tall"], count = 6): Block => {
  const data = scorecard(p).slice(0, count);
  const rowH = z.stat * 1.9;
  return {
    h: data.length * rowH,
    flex: 1,
    draw(g, pal, at) {
      const rh = Math.min(rowH * 1.4, at.h / data.length);
      const valueW = z.stat * 4;
      const barL = at.x + valueW;
      const barR = at.x + at.w - valueW;
      const mid = (barL + barR) / 2;
      const size = Math.min(rh * 0.2, 16);
      const pitch = size * 1.3;
      const cap = Math.max(1, Math.floor((barR - barL) / 2 / pitch) - 1);
      data.forEach((row, i) => {
        const y = at.y + i * rh + (at.h - rh * data.length) / 2;
        text(g, pal, row.label, mid, y + rh * 0.34, z.label, { align: "center", weight: 400, color: pal.muted });
        text(g, pal, fmt(row.a), at.x, y + rh * 0.74, z.stat, { max: valueW - 12, track: -z.stat * 0.03 });
        text(g, pal, fmt(row.b), at.x + at.w, y + rh * 0.74, z.stat, { align: "right", max: valueW - 12, track: -z.stat * 0.03 });
        const best = Math.max(row.a, row.b, 1);
        for (const who of ["a", "b"] as const) {
          const v = who === "a" ? row.a : row.b;
          const run = v <= 0 ? 0 : Math.max(1, Math.round((v / best) * cap));
          g.fillStyle = colourOf(who, pal);
          for (let j = 0; j < run; j++) {
            const x = who === "a" ? mid - 8 - pitch * (j + 1) + (pitch - size) : mid + 8 + pitch * j;
            g.beginPath();
            g.roundRect(x, y + rh * 0.52, size, size, size * 0.24);
            g.fill();
          }
        }
      });
    },
  };
};

/** Both years, one calendar over the other, on one scale of four levels. */
const calendars = (p: Pair, width: number): Block => {
  const one = calendarHeight(p.a, width);
  const gap = 28;
  const lv = sharedLevels(p);
  return {
    h: one * 2 + gap,
    draw(g, pal, at) {
      const a = { x: at.x, y: at.y, w: at.w, h: one };
      const b = { x: at.x, y: at.y + one + gap, w: at.w, h: one };
      // The shared scale: both people's days are levelled together, so equal ink means equal days.
      const paint = (who: Person, r: Pair["a"], box: typeof a) => {
        const targets = calendarOf(who, r, box, lv[who]);
        drawTargets(g, pal, targets.map((t) => ({ ...t, tone: t.tone, alpha: t.alpha })));
      };
      paint("a", p.a, a);
      paint("b", p.b, b);
    },
  };
};

export function planPair(job: PairJob): Plan {
  const { p, format: f } = job;
  const z = SIZES[f.shape];
  const wide = f.shape === "wide";
  const colW = wide ? 470 : f.w - z.M * 2;
  const rightW = f.w - z.M * 2 - colW - 56;
  const lead = [people(job, z)];
  const body = job.template === "scorecard" ? [rows(p, z)] : [calendars(p, wide ? rightW : colW), rows(p, z, wide ? 3 : 3)];
  const footB: Block = { h: z.label * 1.4, draw: (g, pal, at) => text(g, pal, `${handle(p.a)} and ${handle(p.b)}`, at.x, at.y + z.label, z.label, { mono: true, weight: 400, color: pal.muted, max: at.w }) };
  const placed = wide
    ? [...flow([head(p, z), ...lead, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 }, 28, 60), ...flow(body, { x: z.M + colW + 56, y: z.M, w: rightW, h: f.h - z.M * 2 }, 36, 60)]
    : flow([head(p, z), ...lead, ...body, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 });
  return { placed, calendar: null, paint: (g, pal) => paintPlaced(g, pal, placed) };
}

