// The six single-person templates. Each is a list of blocks for a format's shape; the same
// plan paints the live preview, the thumbnails and the exported PNG.

import { drawAvatar, calendarArt, calendarHeight, depthArt, languagesArt, portraitArt, rhythmArt, sortedArt, text, wrap, rgba, type G, type Pal } from "./draw";
import { langBarBlock } from "./langbar";
import { busiestLine, footLine, rhythmLines, statsOf, topLanguageLine, yearLine } from "./data";
import { flow, paintPlaced, type Block, type Placed } from "./flow";
import type { SingleJob } from "./job";
import type { Rect } from "./spec";

interface Sizes {
  M: number;
  avatar: number;
  name: number;
  line: number;
  stat: number;
  label: number;
  hero: number;
  cols: number;
  wordmark: number;
}

const SIZES = {
  tall: { M: 80, avatar: 120, name: 84, line: 38, stat: 60, label: 26, hero: 104, cols: 3, wordmark: 34 },
  square: { M: 72, avatar: 100, name: 68, line: 32, stat: 50, label: 24, hero: 84, cols: 3, wordmark: 30 },
  wide: { M: 52, avatar: 76, name: 50, line: 26, stat: 42, label: 20, hero: 56, cols: 2, wordmark: 26 },
} satisfies Record<string, Sizes>;

export interface Plan {
  placed: Placed[];
  /** Where the calendar lands, for the field to take over on screen. */
  calendar: Rect | null;
  paint(g: G, pal: Pal): void;
}

const head = (job: SingleJob, z: Sizes): Block => ({
  h: z.wordmark * 1.3,
  draw: (g, pal, at) => {
    text(g, pal, "Orbyn Recap", at.x, at.y + z.wordmark, z.wordmark);
    text(g, pal, yearLine(job.r), at.x + at.w, at.y + z.wordmark, z.wordmark * 0.82, { align: "right", mono: true, weight: 400, color: pal.muted });
  },
});

/** The avatar beside the name, and one line under it. */
const identity = (job: SingleJob, z: Sizes, line: string | null): Block => ({
  h: z.avatar,
  draw: (g, pal, at) => {
    drawAvatar(g, pal, job.r, job.img, at.x + z.avatar / 2, at.y + z.avatar / 2, z.avatar);
    const x = at.x + z.avatar + z.avatar * 0.26;
    const name = job.r.name ?? `@${job.r.login}`;
    text(g, pal, name, x, at.y + z.avatar * (line ? 0.5 : 0.62), z.name, { max: at.w - (x - at.x), track: -z.name * 0.035 });
    if (line) text(g, pal, line, x, at.y + z.avatar * 0.5 + z.line * 1.45, z.line, { color: pal.body, max: at.w - (x - at.x) });
  },
});

const statsBlock = (stats: [string, string][], z: Sizes, cols: number): Block => {
  const rowH = z.stat + z.label * 2.2 + 18;
  return {
    h: Math.ceil(stats.length / cols) * rowH - 18,
    draw: (g, pal, at) =>
      stats.forEach(([label, value], i) => {
        const x = at.x + (i % cols) * (at.w / cols);
        const y = at.y + Math.floor(i / cols) * rowH;
        text(g, pal, value, x, y + z.stat, z.stat, { max: at.w / cols - 24, track: -z.stat * 0.03 });
        text(g, pal, label, x, y + z.stat + z.label * 1.55, z.label, { weight: 400, color: pal.muted });
      }),
  };
};

/** A large statement, wrapped. Each line of text may take up to two rows. */
const hero = (lines: string[], z: Sizes, width: number, color?: string): Block => {
  const per = Math.max(8, Math.floor(width / (z.hero * 0.5)));
  const rowsOf = (l: string) => Math.min(2, Math.max(1, Math.ceil(l.length / per)));
  const rows = lines.reduce((a, l) => a + rowsOf(l), 0);
  return {
    h: rows * z.hero * 1.06 + z.hero * 0.1,
    draw: (g, pal, at) => {
      let y = at.y + z.hero * 0.84;
      for (const line of lines) y += wrap(g, pal, line, at.x, y, at.w, z.hero, z.hero * 1.06, 2, { color: color ?? pal.heading, track: -z.hero * 0.03 }) * z.hero * 1.06;
    },
  };
};

const note = (s: string | null, z: Sizes, hl = false): Block => ({
  h: s ? z.line * 1.5 : 0,
  draw: (g, pal, at) => {
    if (s) text(g, pal, s, at.x, at.y + z.line, z.line, { mono: true, weight: 400, color: hl ? rgba(pal.hl) : pal.muted, max: at.w });
  },
});

const foot = (job: SingleJob, z: Sizes): Block => ({
  h: z.label * 1.4,
  draw: (g, pal, at) => text(g, pal, footLine(job.r), at.x, at.y + z.label, z.label, { mono: true, weight: 400, color: pal.muted }),
});

const art = (draw: (g: G, pal: Pal, at: Rect) => void, flex = 1, min = 200): Block => ({ h: min, flex, draw });

export function planSingle(job: SingleJob): Plan {
  const { r, format: f } = job;
  const z: Sizes = SIZES[f.shape];
  const wide = f.shape === "wide";
  const colW = wide ? 470 : f.w - z.M * 2;
  const stats = statsOf(r);

  // Per template: what leads (identity and words) and what fills (the art).
  let lead: Block[];
  let body: Block[];
  switch (job.template) {
    case "calendar":
      lead = [identity(job, z, r.persona.title), statsBlock(stats, z, z.cols)];
      body = [
        { h: calendarHeight(r, wide ? f.w - colW - z.M * 2 - 56 : colW), tag: "calendar", draw: (g, pal, at) => !job.fieldCalendar && calendarArt(g, pal, r, at) },
        langBarBlock(r, z.label, wide ? 2 : z.cols),
      ];
      break;
    case "depth":
      lead = [identity(job, z, r.persona.title), statsBlock(stats.slice(0, 3), z, wide ? 3 : z.cols)];
      body = [art((g, pal, at) => depthArt(g, pal, r, at), 1, 260)];
      break;
    case "sorted":
      lead = [identity(job, z, null), hero([r.persona.title], z, colW), { h: z.line * 2.7, draw: (g, pal, at) => void wrap(g, pal, r.persona.line, at.x, at.y + z.line, at.w, z.line, z.line * 1.35, 2, { color: pal.body, weight: 400 }) }, note(busiestLine(r), z, true)];
      body = [art((g, pal, at) => sortedArt(g, pal, r, at), 1, 260)];
      break;
    case "portrait":
      lead = [identity(job, z, null), statsBlock(stats.slice(0, 1), z, 1)];
      body = [art((g, pal, at) => portraitArt(g, pal, r, job.img, at), 1, 260)];
      break;
    case "languages":
      lead = [identity(job, z, null), hero([topLanguageLine(r)], z, colW)];
      body = [art((g, pal, at) => languagesArt(g, pal, r, at), 1, 260)];
      break;
    case "rhythm":
      lead = [identity(job, z, null), hero(rhythmLines(r), { ...z, hero: z.hero * 0.72 }, colW)];
      body = [art((g, pal, at) => rhythmArt(g, pal, r, at), 1, 260)];
      break;
  }
  const headB = head(job, z);
  const footB = foot(job, z);
  const placed = wide
    ? [...flow([headB, ...lead, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 }, 28, 60), ...flow(body, { x: z.M + colW + 56, y: z.M, w: f.w - z.M * 2 - colW - 56, h: f.h - z.M * 2 }, 36, 60)]
    : flow([headB, ...lead, ...body, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 });
  const cal = placed.find((p) => p.block.tag === "calendar")?.at ?? null;
  return { placed, calendar: cal, paint: (g, pal) => paintPlaced(g, pal, placed) };
}
