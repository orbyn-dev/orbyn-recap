// The compare poster as a 1080×1350 PNG: both names, the scorecard and both calendars.
// It uses the current theme's page, ink and highlight, Geist, flat cells, no stars.

import type { Recap } from "./api";
import { cssRgb } from "./field";
import { INK } from "./layouts";
import { display, fmt, handle, scorecard, sharedLevels, type Pair, type Person } from "./compare-data";

const W = 1080;
const H = 1350;
const M = 80;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export async function renderComparePoster(p: Pair): Promise<Blob> {
  const root = getComputedStyle(document.documentElement);
  const token = (name: string) => root.getPropertyValue(name).trim();
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = token("--font-mono");
  await Promise.all([document.fonts.load(`500 64px ${sans}`), document.fonts.load(`400 26px ${mono}`)]);

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable");

  const heading = token("--th-text-heading");
  const muted = token("--th-text-muted");
  const ghost = Number(token("--cell-ghost-alpha")) || 0.08;
  const rgb = { a: cssRgb(token("--cell-ink")), b: cssRgb(token("--hl")) };
  const solid = (who: Person, alpha = 1) => `rgba(${rgb[who][0]},${rgb[who][1]},${rgb[who][2]},${alpha})`;

  ctx.fillStyle = token("--th-bg-page");
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = heading;
  ctx.font = `500 34px ${sans}`;
  ctx.fillText("Orbyn Recap", M, 118);
  ctx.fillStyle = muted;
  ctx.font = `400 28px ${mono}`;
  ctx.textAlign = "right";
  ctx.fillText(String(p.a.year), W - M, 118);
  ctx.textAlign = "left";

  // Both names, each next to its colour.
  const names: [Person, Recap, number][] = [
    ["a", p.a, 232],
    ["b", p.b, 330],
  ];
  for (const [who, r, y] of names) {
    ctx.fillStyle = solid(who);
    ctx.beginPath();
    ctx.roundRect(M, y - 44, 44, 44, 12);
    ctx.fill();
    ctx.fillStyle = heading;
    ctx.font = `500 76px ${sans}`;
    ctx.letterSpacing = "-2.6px";
    ctx.fillText(fit(ctx, display(r), W - M * 2 - 76), M + 76, y);
    ctx.letterSpacing = "0px";
  }
  ctx.fillStyle = muted;
  ctx.font = `400 28px ${mono}`;
  ctx.fillText(`${handle(p.a)} and ${handle(p.b)}`, M, 392);

  // Scorecard: A's number, the row, B's number, and a bar to each side built from cells.
  const rows = scorecard(p);
  const rowH = 82;
  const top = 470;
  const valueW = 170;
  const barL = M + valueW + 10;
  const barR = W - M - valueW - 10;
  const mid = (barL + barR) / 2;
  const reach = (barR - barL) / 2 - 8;
  const size = 14;
  const pitch = size * 1.3;
  const cap = Math.floor(reach / pitch);
  rows.forEach((row, i) => {
    const y = top + i * rowH;
    ctx.fillStyle = muted;
    ctx.font = `400 25px ${sans}`;
    ctx.textAlign = "center";
    ctx.fillText(row.label, mid, y);
    ctx.textAlign = "left";
    ctx.fillStyle = heading;
    ctx.font = `500 44px ${sans}`;
    ctx.letterSpacing = "-1.2px";
    ctx.fillText(fit(ctx, fmt(row.a), valueW), M, y + 34);
    ctx.textAlign = "right";
    ctx.fillText(fit(ctx, fmt(row.b), valueW), W - M, y + 34);
    ctx.textAlign = "left";
    ctx.letterSpacing = "0px";
    const best = Math.max(row.a, row.b, 1);
    for (const who of ["a", "b"] as const) {
      const value = who === "a" ? row.a : row.b;
      const run = value <= 0 ? 0 : Math.max(1, Math.round((value / best) * cap));
      ctx.fillStyle = solid(who);
      for (let j = 0; j < run; j++) {
        const x = who === "a" ? mid - 6 - pitch * (j + 1) + (pitch - size) : mid + 6 + pitch * j;
        ctx.beginPath();
        ctx.roundRect(x, y + 14, size, size, size * 0.24);
        ctx.fill();
      }
    }
  });

  // Both years, on one scale of four levels.
  const lv = sharedLevels(p);
  const calendar = (who: Person, r: Recap, y0: number) => {
    const first = r.calendar[0]?.weekday ?? 0;
    const weeks = Math.ceil((r.calendar.length + first) / 7);
    const cell = (W - M * 2) / weeks;
    const s = cell * 0.8;
    r.calendar.forEach((_, i) => {
      const idx = i + first;
      const level = lv[who][i] ?? 0;
      ctx.fillStyle = solid(who, level === 0 ? ghost : INK[level - 1]!);
      ctx.beginPath();
      ctx.roundRect(M + Math.floor(idx / 7) * cell, y0 + (idx % 7) * cell, s, s, s * 0.24);
      ctx.fill();
    });
  };
  calendar("a", p.a, 1000);
  calendar("b", p.b, 1140);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
}
