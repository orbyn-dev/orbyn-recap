// The six single-person templates. Each is a list of blocks for a format's shape; the same
// plan paints the live preview, the thumbnails and the exported PNG.

import { MIN_TEXT, drawAvatar, calendarArt, calendarHeight, depthArt, languagesArt, portraitArt, rhythmArt, sortedArt, text, wrap, rgba, type G, type Pal } from "./draw";
import { langBarBlock } from "./langbar";
import { SHORT_LABELS, achievementsOf, badgesOf, busiestLine, footLine, rhythmLines, statsOf, topLanguageLine, yearLine } from "./data";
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
  tall: { M: 80, avatar: 120, name: 84, line: 38, stat: 60, label: 32, hero: 104, cols: 3, wordmark: 40 },
  square: { M: 72, avatar: 100, name: 68, line: 34, stat: 50, label: 32, hero: 84, cols: 3, wordmark: 36 },
  wide: { M: 52, avatar: 76, name: 50, line: 32, stat: 42, label: 32, hero: 56, cols: 2, wordmark: 32 },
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
    const w = text(g, pal, "Orbyn Recap", at.x, at.y + z.wordmark, z.wordmark);
    // The year line only sits beside the wordmark when both fit at full size; otherwise the foot carries it.
    if (headFits(g, pal, job, z, w, at.w)) text(g, pal, yearLine(job.r), at.x + at.w, at.y + z.wordmark, z.wordmark, { align: "right", mono: true, weight: 400, color: pal.muted });
  },
});

/** Whether the wordmark and the year line fit on one row at their full size. */
function headFits(g: G, pal: Pal, job: SingleJob, z: Sizes, wordW: number, width: number): boolean {
  g.font = `400 ${Math.max(MIN_TEXT, z.wordmark)}px ${pal.mono}`;
  return wordW + g.measureText(yearLine(job.r)).width + 32 <= width;
}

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
        const room = at.w / cols - 48;
        text(g, pal, value, x, y + z.stat, z.stat, { max: room, track: -z.stat * 0.03 });
        // A label too long for its column uses its short form; anything still too long is cut, never overlaps.
        g.font = `400 ${Math.max(MIN_TEXT, z.label)}px ${pal.sans}`;
        const fitted = g.measureText(label).width > room ? (SHORT_LABELS[label] ?? label) : label;
        text(g, pal, fitted, x, y + z.stat + z.label * 1.55, z.label, { weight: 400, color: pal.muted, max: room });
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

/** The milestone badges as outlined pills on one row. Pills that do not fit are left out. */
const badgesBlock = (labels: string[], z: Sizes): Block[] => {
  if (!labels.length) return [];
  const size = z.label;
  const pad = size * 0.6;
  const ph = size * 1.7;
  return [
    {
      h: ph,
      draw: (g, pal, at) => {
        g.font = `500 ${size}px ${pal.sans}`;
        let x = at.x;
        for (const label of labels) {
          const w = g.measureText(label).width + pad * 2;
          if (x + w > at.x + at.w) break;
          g.beginPath();
          if (typeof g.roundRect === "function") g.roundRect(x + 1, at.y + 1, w - 2, ph - 2, ph / 2);
          else g.rect(x + 1, at.y + 1, w - 2, ph - 2);
          g.lineWidth = 2;
          g.strokeStyle = rgba(pal.hl);
          g.stroke();
          text(g, pal, label, x + pad, at.y + ph / 2 + size * 0.36, size, { color: pal.heading });
          x += w + size * 0.4;
        }
      },
    },
  ];
};

/** Public GitHub achievements as subtle neutral-border pills across up to `maxRows` rows, with a "+N more" pill if needed. */
const achievementsBlock = (labels: string[], z: Sizes, width: number, maxRows = 2): Block[] => {
  if (!labels.length) return [];
  const size = Math.max(MIN_TEXT, z.label);
  const pad = size * 0.55;
  const ph = size * 1.55;
  const gapX = size * 0.35;
  const rowGap = size * 0.35;
  const estRowW = labels.reduce((sum, s, i) => sum + s.length * size * 0.62 + pad * 2 + (i > 0 ? gapX : 0), 0);
  const rowsEst = maxRows <= 1 || estRowW <= width ? 1 : 2;
  const blockH = rowsEst === 1 ? ph : ph * 2 + rowGap;
  return [
    {
      h: blockH,
      draw: (g, pal, at) => {
        g.font = `500 ${size}px ${pal.sans}`;
        const maxRows = at.h >= ph * 2 + rowGap - 1 ? 2 : 1;
        const pillW = (s: string) => Math.min(at.w, g.measureText(s).width + pad * 2);
        const rows: { text: string; w: number }[][] = [[]];
        let row = 0;
        let x = 0;
        let placedCount = 0;

        for (let i = 0; i < labels.length; i++) {
          const label = labels[i]!;
          const w = pillW(label);
          const need = x === 0 ? w : gapX + w;
          if (x + need <= at.w) {
            rows[row]!.push({ text: label, w });
            x += need;
            placedCount++;
          } else if (row + 1 < maxRows) {
            row++;
            rows.push([]);
            rows[row]!.push({ text: label, w });
            x = w;
            placedCount++;
          } else {
            break;
          }
        }

        let remaining = labels.length - placedCount;
        if (remaining > 0) {
          const last = rows[rows.length - 1]!;
          const rowWidth = (items: { w: number }[]) => items.reduce((sum, it, idx) => sum + it.w + (idx > 0 ? gapX : 0), 0);
          let moreText = `+${remaining} more`;
          let moreW = pillW(moreText);
          while (last.length > 0 && rowWidth(last) + gapX + moreW > at.w) {
            last.pop();
            remaining++;
            moreText = `+${remaining} more`;
            moreW = pillW(moreText);
          }
          if (rowWidth(last) + (last.length > 0 ? gapX : 0) + moreW <= at.w) {
            last.push({ text: moreText, w: moreW });
          }
        }

        rows.forEach((items, rIdx) => {
          let px = at.x;
          const py = at.y + rIdx * (ph + rowGap);
          for (const item of items) {
            g.beginPath();
            if (typeof g.roundRect === "function") g.roundRect(px + 1, py + 1, item.w - 2, ph - 2, ph / 2);
            else g.rect(px + 1, py + 1, item.w - 2, ph - 2);
            g.fillStyle = pal.surface;
            g.fill();
            g.lineWidth = 1.5;
            g.strokeStyle = pal.bd;
            g.stroke();
            text(g, pal, item.text, px + pad, py + ph / 2 + size * 0.36, size, { color: pal.body, weight: 500, max: item.w - pad * 2 });
            px += item.w + gapX;
          }
        });
      },
    },
  ];
};

const foot = (job: SingleJob, z: Sizes): Block => ({
  h: z.label * 1.4,
  draw: (g, pal, at) => {
    g.font = `500 ${Math.max(MIN_TEXT, z.wordmark)}px ${pal.sans}`;
    const fits = headFits(g, pal, job, z, g.measureText("Orbyn Recap").width, at.w);
    text(g, pal, fits ? footLine(job.r) : yearLine(job.r), at.x, at.y + z.label, z.label, { mono: true, weight: 400, color: pal.muted, max: at.w });
  },
});

const art = (draw: (g: G, pal: Pal, at: Rect) => void, flex = 1, min = 200): Block => ({ h: min, flex, draw });

export function planSingle(job: SingleJob, maxAchRows = 2): Plan {
  const { r, format: f } = job;
  const z: Sizes = SIZES[f.shape];
  const wide = f.shape === "wide";
  const colW = wide ? 470 : f.w - z.M * 2;
  const stats = statsOf(r, job.stats);
  const badges = badgesBlock(job.badges === false ? [] : badgesOf(r), z);
  const achievements = achievementsBlock(job.achievements === false ? [] : achievementsOf(r), z, colW, maxAchRows);

  // Per template: what leads (identity and words) and what fills (the art).
  let lead: Block[];
  let body: Block[];
  switch (job.template) {
    case "calendar":
      lead = [identity(job, z, r.persona.title), statsBlock(wide ? stats.slice(0, 4) : stats, z, z.cols), ...badges, ...achievements];
      body = [
        { h: calendarHeight(r, wide ? f.w - colW - z.M * 2 - 56 : colW), tag: "calendar", draw: (g, pal, at) => !job.fieldCalendar && calendarArt(g, pal, r, at) },
        langBarBlock(r, z.label, wide ? 1 : z.cols, wide ? 3 : 4),
      ];
      break;
    case "depth":
      lead = [identity(job, z, r.persona.title), statsBlock(wide ? stats.slice(0, 2) : stats.slice(0, 3), z, wide ? 2 : z.cols), ...badges, ...achievements];
      body = [art((g, pal, at) => depthArt(g, pal, r, at), 1, 260)];
      break;
    case "sorted":
      lead = [identity(job, z, null), hero([r.persona.title], z, colW), { h: z.line * 2.7, draw: (g, pal, at) => void wrap(g, pal, r.persona.line, at.x, at.y + z.line, at.w, z.line, z.line * 1.35, 2, { color: pal.body, weight: 400 }) }, note(busiestLine(r), z, true), ...badges, ...achievements];
      body = [art((g, pal, at) => sortedArt(g, pal, r, at), 1, 260)];
      break;
    case "portrait":
      lead = [identity(job, z, null), statsBlock(stats.slice(0, 1), z, 1), ...badges, ...achievements];
      body = [art((g, pal, at) => portraitArt(g, pal, r, job.img, at), 1, 260)];
      break;
    case "languages":
      lead = [identity(job, z, null), hero([topLanguageLine(r)], z, colW), ...badges, ...achievements];
      body = [art((g, pal, at) => languagesArt(g, pal, r, at), 1, 260)];
      break;
    case "rhythm":
      lead = [identity(job, z, null), hero(rhythmLines(r), { ...z, hero: z.hero * 0.72 }, colW), ...badges, ...achievements];
      body = [art((g, pal, at) => rhythmArt(g, pal, r, at), 1, 260)];
      break;
  }
  const headB = head(job, z);
  const footB = foot(job, z);
  const placed = wide
    ? [...flow([headB, ...lead, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 }, 28, 60), ...flow(body, { x: z.M + colW + 56, y: z.M, w: f.w - z.M * 2 - colW - 56, h: f.h - z.M * 2 }, 36, 60)]
    : flow([headB, ...lead, ...body, footB], { x: z.M, y: z.M, w: colW, h: f.h - z.M * 2 });
  // Achievements and badges are extra: compact achievements to 1 row first, then drop achievements, then badges.
  if (placed.some((p) => p.at.y + p.at.h > f.h - z.M + 0.5)) {
    if (achievements.length && maxAchRows > 1) return planSingle(job, 1);
    if (achievements.length) return planSingle({ ...job, achievements: false }, 1);
    if (badges.length) return planSingle({ ...job, badges: false }, 1);
  }
  const cal = placed.find((p) => p.block.tag === "calendar")?.at ?? null;
  return { placed, calendar: cal, paint: (g, pal) => paintPlaced(g, pal, placed) };
}
