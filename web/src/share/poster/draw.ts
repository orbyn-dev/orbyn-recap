// Drawing primitives and the pieces of art every template uses. Everything draws in the
// poster's own units (1080 wide for the feeds) onto any canvas context; the caller scales it,
// so the live preview, the thumbnails and the exported PNG are the same drawing.

import type { Recap } from "../../data/api";
import { levelsFromImage, monogramOf, type Who } from "../../ui/avatar";
import { DEFAULT_VIEW, cssRgb, project, type Target, type Tone } from "../../field/field";
import { langRuns, rowsOf, type LangRow } from "../../field/lang-rows";
import * as layout from "../../field/layouts";
import { INK } from "../../field/layouts";
import type { Rect } from "./spec";

export type G = CanvasRenderingContext2D;
export type Rgb = [number, number, number];

/** The theme's colours and fonts, read once per drawing. */
export interface Pal {
  bg: Rgb;
  heading: string;
  body: string;
  muted: string;
  ink: Rgb;
  hl: Rgb;
  ghost: number;
  surface: string;
  bd: string;
  sans: string;
  mono: string;
  dark: boolean;
}

export function readPal(): Pal {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const bg = cssRgb(token("--th-bg-page") || "#fff", [255, 255, 255]);
  const dark = (bg[0] * 299 + bg[1] * 587 + bg[2] * 114) / 1000 < 128;
  return {
    bg,
    heading: token("--th-text-heading"),
    body: token("--th-text-body"),
    muted: token("--th-text-muted"),
    ink: cssRgb(token("--cell-ink") || "#000"),
    hl: cssRgb(token("--hl") || "#f60"),
    ghost: Number(token("--cell-ghost-alpha")) || 0.08,
    surface: token("--th-sf-05") || "rgba(0,0,0,0.05)",
    bd: token("--th-bd-strong") || token("--th-bd-default") || "rgba(0,0,0,0.14)",
    sans: getComputedStyle(document.body).fontFamily,
    mono: token("--font-mono"),
    dark,
  };
}

export const rgba = (c: Rgb, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;

function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The colour and alpha a field tone resolves to on this poster. */
export function toneColor(tone: Tone, pal: Pal, alpha = 1): string {
  if ("ghost" in tone) return rgba(pal.ink, pal.ghost * alpha);
  if ("hl" in tone) return rgba(pal.hl, alpha);
  if ("hex" in tone) return rgba(hexRgb(tone.hex), alpha);
  return rgba(pal.ink, tone.ink * alpha);
}

export interface TextOpts {
  weight?: number;
  color?: string;
  mono?: boolean;
  align?: CanvasTextAlign;
  /** Letter spacing in px at this size. */
  track?: number;
  /** Shrinks the text, down to 60%, then truncates, to fit this width. */
  max?: number;
}

/** Draws one line on its baseline. Returns the width drawn. */
/** No poster text is smaller than this at the 1080px export; a layout restacks instead of shrinking it. */
export const MIN_TEXT = 32;

export function text(g: G, pal: Pal, s: string, x: number, y: number, size: number, o: TextOpts = {}): number {
  const font = (px: number) => `${o.weight ?? 500} ${px}px ${o.mono ? pal.mono : pal.sans}`;
  g.textBaseline = "alphabetic";
  g.textAlign = o.align ?? "left";
  g.fillStyle = o.color ?? pal.heading;
  size = Math.max(size, MIN_TEXT);
  let px = size;
  g.font = font(px);
  g.letterSpacing = `${(o.track ?? 0) * (px / size)}px`;
  let out = s;
  if (o.max) {
    while (g.measureText(out).width > o.max && px > Math.max(size * 0.6, MIN_TEXT)) {
      px -= 1;
      g.font = font(px);
      g.letterSpacing = `${(o.track ?? 0) * (px / size)}px`;
    }
    if (g.measureText(out).width > o.max) {
      while (out.length > 1 && g.measureText(`${out.trimEnd()}…`).width > o.max) out = out.slice(0, -1);
      out = `${out.trimEnd()}…`;
    }
  }
  g.fillText(out, x, y);
  const w = g.measureText(out).width;
  g.letterSpacing = "0px";
  return w;
}

/** Wraps text to a width, at most `lines` lines. Returns the number of lines drawn. */
export function wrap(g: G, pal: Pal, s: string, x: number, y: number, width: number, size: number, lineH: number, lines: number, o: TextOpts = {}): number {
  size = Math.max(size, MIN_TEXT);
  g.font = `${o.weight ?? 500} ${size}px ${o.mono ? pal.mono : pal.sans}`;
  const words = s.split(/\s+/);
  const rows: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > width && line) {
      rows.push(line);
      line = w;
    } else line = next;
  }
  if (line) rows.push(line);
  const shown = rows.slice(0, lines);
  if (rows.length > lines) shown[lines - 1] = `${shown[lines - 1]!.replace(/[.,;:]?$/, "")}…`;
  shown.forEach((row, i) => text(g, pal, row, x, y + i * lineH, size, { ...o, max: width }));
  return shown.length;
}

/** Fills rounded cells from field targets: the same shapes the live field draws. */
export function drawTargets(g: G, pal: Pal, targets: Target[]): void {
  for (const t of targets) {
    if (!t || t.hold || (t.alpha ?? 1) <= 0.004 || t.w < 0.3 || t.h < 0.3 || t.depth) continue;
    g.fillStyle = toneColor(t.tone, pal, t.alpha ?? 1);
    g.beginPath();
    if (t.top) {
      const r = Math.min(t.top, t.w / 2, t.h);
      g.roundRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, [r, r, 0, 0]);
    } else g.roundRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, t.radius ?? Math.min(t.w, t.h) * 0.24);
    g.fill();
  }
}

/** A round avatar: the picture covering the circle, or the monogram on a quiet surface. */
export function drawAvatar(g: G, pal: Pal, who: Who, img: HTMLImageElement | null, cx: number, cy: number, d: number): void {
  g.save();
  g.beginPath();
  g.arc(cx, cy, d / 2, 0, Math.PI * 2);
  g.clip();
  if (img && img.naturalWidth > 0) {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, cx - d / 2, cy - d / 2, d, d);
    g.restore();
    return;
  }
  g.fillStyle = pal.surface;
  g.fillRect(cx - d / 2, cy - d / 2, d, d);
  g.restore();
  const letter = monogramOf(who);
  g.font = `500 ${Math.max(MIN_TEXT, d * 0.46)}px ${pal.sans}`;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillStyle = pal.heading;
  const m = g.measureText(letter);
  g.fillText(letter, cx, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}

// ---- Art: each fills a rectangle ----

/** Ink by quartile with the busiest day lit, as on the story's calendars. */
export function calendarTones(r: Recap): (i: number, level: number) => Tone {
  const busy = r.busiest_day?.date;
  return (i, level) => (r.calendar[i]!.date === busy && level > 0 ? { hl: true } : level === 0 ? { ghost: true } : { ink: INK[level - 1]! });
}

export function calendarArt(g: G, pal: Pal, r: Recap, rect: Rect): void {
  drawTargets(g, pal, layout.calendar(r, rect, { tone: calendarTones(r) }));
}

/** Height of the calendar the width allows: seven rows of the week grid. */
export const calendarHeight = (r: Recap, w: number): number => layout.calendarGeom(r, { x: 0, y: 0, w, h: w }).bounds.h;

export function sortedArt(g: G, pal: Pal, r: Recap, rect: Rect): void {
  drawTargets(g, pal, layout.sorted(r, rect));
}

export function portraitArt(g: G, pal: Pal, r: Recap, img: HTMLImageElement | null, rect: Rect): void {
  const n = 19;
  drawTargets(g, pal, layout.portrait(levelsFromImage(img, r, n), n, rect, r.calendar.length));
}

/** The 3D year as a still at the default view: columns back to front, two shaded sides and a top. */
export function depthArt(g: G, pal: Pal, r: Recap, rect: Rect): void {
  const view = DEFAULT_VIEW;
  const cols = layout.depthTargets(r, rect, { view });
  const yaw = (view.yaw * Math.PI) / 180;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const lift = Math.cos((view.pitch * Math.PI) / 180);
  const mix = (c: Rgb, f: number, a: number) => `rgba(${(pal.bg[0] + (c[0] - pal.bg[0]) * f) | 0},${(pal.bg[1] + (c[1] - pal.bg[1]) * f) | 0},${(pal.bg[2] + (c[2] - pal.bg[2]) * f) | 0},${a})`;
  const order = cols.filter((t) => t.depth).sort((a, b) => a.depth!.gx * sin + a.depth!.gy * cos - (b.depth!.gx * sin + b.depth!.gy * cos));
  for (const t of order) {
    const d = t.depth!;
    const half = d.s / 2;
    const ground = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([dx, dy]) => {
      const [px, py] = project(view, d.gx + dx * half, d.gy + dy * half, 0);
      return [d.cx + px, d.cy + py] as const;
    });
    const up = d.ht * lift;
    const top = ground.map(([x, y]) => [x, y - up] as const);
    const base: Rgb = "hl" in t.tone ? pal.hl : pal.ink;
    const alpha = "ghost" in t.tone ? pal.ghost : 1;
    if (up > 0.5) {
      const normals = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
      normals.forEach(([nx, ny], k) => {
        if (nx * sin + ny * cos <= 0.01) return;
        const k2 = (k + 1) % 4;
        g.fillStyle = mix(base, nx * cos - ny * sin >= 0 ? 0.72 : 0.5, alpha);
        g.beginPath();
        g.moveTo(ground[k]![0], ground[k]![1]);
        g.lineTo(ground[k2]![0], ground[k2]![1]);
        g.lineTo(top[k2]![0], top[k2]![1]);
        g.lineTo(top[k]![0], top[k]![1]);
        g.closePath();
        g.fill();
      });
    }
    g.fillStyle = rgba(base, alpha);
    g.beginPath();
    top.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
}

/** Language rows: swatch and name, cells in the language's colour, the share. A colour never stands without its name. */
export function languagesArt(g: G, pal: Pal, r: Recap, rect: Rect, rows: LangRow[] = rowsOf(r)): void {
  if (!rows.length) return;
  const rh = Math.min(rect.h / rows.length, 120);
  const top = rect.y + (rect.h - rh * rows.length) / 2;
  const size = Math.min(rh * 0.34, 30);
  const nameW = Math.min(rect.w * 0.4, 330);
  const shareW = MIN_TEXT * 2.6;
  const tracks = rows.map((_, i) => ({ x: rect.x + nameW, y: top + i * rh + rh / 2 - size, w: rect.w - nameW - shareW, h: size * 2 }));
  g.save();
  // Cells use at most the poster's own cell size.
  drawTargets(g, pal, langRuns(rows, tracks, r.calendar.length, { size }));
  g.restore();
  rows.forEach((row, i) => {
    const cy = top + i * rh + rh / 2;
    const sw = size * 0.8;
    g.fillStyle = row.color ?? rgba(pal.ink, INK[1]);
    g.beginPath();
    g.roundRect(rect.x, cy - sw / 2, sw, sw, sw * 0.24);
    g.fill();
    text(g, pal, row.name, rect.x + sw + size * 0.5, cy + MIN_TEXT * 0.34, MIN_TEXT, { max: nameW - sw - size * 0.8, color: pal.heading });
    text(g, pal, `${row.share > 0 && row.share < 1 ? "<1" : Math.round(row.share)}%`, rect.x + rect.w, cy + MIN_TEXT * 0.34, MIN_TEXT, { align: "right", mono: true, color: pal.muted, weight: 400 });
  });
}

/** Weekday and month bars built from days, with their axis labels. Side by side, or stacked in a tall box. */
export function rhythmArt(g: G, pal: Pal, r: Recap, rect: Rect): void {
  const stacked = rect.w < rect.h * 0.9;
  const gap = Math.min(rect.w, rect.h) * 0.08;
  const label = Math.max(MIN_TEXT, Math.min(rect.w, rect.h) * 0.055);
  const a: Rect = stacked ? { x: rect.x, y: rect.y, w: rect.w, h: (rect.h - gap) / 2 } : { x: rect.x, y: rect.y, w: (rect.w - gap) * 0.37, h: rect.h };
  const b: Rect = stacked ? { x: rect.x, y: a.y + a.h + gap, w: rect.w, h: a.h } : { x: a.x + a.w + gap, y: rect.y, w: rect.w - a.w - gap, h: rect.h };
  const one = (stack: layout.Stack, names: string[]) => {
    drawTargets(g, pal, stack.targets);
    names.forEach((n, i) => text(g, pal, n, stack.columns[i]!.x, stack.base + label * 1.25, label, { align: "center", mono: true, weight: 400, color: pal.muted }));
  };
  const inner = (box: Rect): Rect => ({ ...box, h: box.h - label * 1.9 });
  one(layout.weekdayStack(r, inner(a)), ["S", "M", "T", "W", "T", "F", "S"]);
  one(layout.monthStack(r, inner(b)), ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"]);
}
