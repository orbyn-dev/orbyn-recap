// One place that turns a job into pixels. The preview, the thumbnails and the exported PNG
// all call `paint`, so they cannot drift apart.

import { readPal, type G } from "./draw";
import type { Job } from "./job";
import { planPair } from "./compare";
import { planSingle, type Plan } from "./templates";

export const planOf = (job: Job): Plan => (job.kind === "single" ? planSingle(job) : planPair(job));

/** The fonts the posters use, loaded before the first drawing. */
export async function ensureFonts(): Promise<void> {
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim();
  await Promise.all([document.fonts.load(`500 64px ${sans}`), document.fonts.load(`400 26px ${sans}`), document.fonts.load(`400 26px ${mono}`)]).catch(() => undefined);
}

/** Paints the poster at its own size (1080 wide for the feeds) onto a context, background included. */
export function paint(g: G, job: Job): Plan {
  const pal = readPal();
  const { w, h } = job.format;
  g.save();
  g.clearRect(0, 0, w, h);
  g.fillStyle = `rgb(${pal.bg.join(",")})`;
  g.fillRect(0, 0, w, h);
  const plan = planOf(job);
  plan.paint(g, pal);
  g.restore();
  return plan;
}

/** Draws into a canvas at a CSS width, sharp on any screen. */
export function paintInto(canvas: HTMLCanvasElement, job: Job, cssWidth: number): Plan | null {
  const { w, h } = job.format;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = Math.max(1, Math.round(cssWidth * dpr));
  canvas.width = px;
  canvas.height = Math.max(1, Math.round((px * h) / w));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${(cssWidth * h) / w}px`;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.setTransform(px / w, 0, 0, px / w, 0, 0);
  return paint(g, job);
}

/** The exported PNG: the format's own size, the live theme, no field overlay. */
export async function renderBlob(job: Job): Promise<Blob> {
  await ensureFonts();
  const c = document.createElement("canvas");
  c.width = job.format.w;
  c.height = job.format.h;
  const g = c.getContext("2d");
  if (!g) throw new Error("2D canvas is unavailable");
  paint(g, job.kind === "single" ? { ...job, fieldCalendar: false } : job);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
}
