// The last scene: a poster of the year. The field draws the calendar into the
// poster's slot; "Save image" draws the same poster as a 1080×1350 PNG.

import type { Recap } from "./api";
import { MONTHS, WEEKDAYS, h, rise, riseAll } from "./anim";
import { cssRgb } from "./field";
import * as layout from "./layouts";
import { boxOf, INK } from "./layouts";
import { slot, type Scene } from "./scenes";

const fmt = (n: number) => n.toLocaleString("en-US");

function stats(r: Recap): [string, string][] {
  const month = layout.argmax(r.months);
  const day = layout.argmax(r.weekdays);
  const quiet = r.totals.contributions === 0;
  return [
    ["Contributions", fmt(r.totals.contributions)],
    ["Longest streak", `${fmt(r.longest_streak.days)} ${r.longest_streak.days === 1 ? "day" : "days"}`],
    ["Top language", r.languages[0]?.name ?? "None"],
    ["Peak month", quiet ? "None" : (MONTHS[month] ?? "None")],
    ["Best day", quiet ? "None" : (WEEKDAYS[day] ?? "None")],
    ["Pull requests", fmt(r.totals.pull_requests)],
  ];
}

export function summaryScene(r: Recap, actions: { replay(): void; restart(): void }): Scene {
  const grid = h("dl", { class: "poster-stats" });
  for (const [k, v] of stats(r)) grid.append(h("div", {}, h("dt", { class: "caption", text: k }), h("dd", { class: "poster-value", text: v })));

  const s = slot("The year's calendar, one square for each day", "slot-calendar");
  const langBar = h("div", { class: "poster-langs", attrs: { "aria-hidden": "true" } });
  for (const l of r.languages) {
    const seg = h("span");
    seg.style.flex = String(l.share);
    seg.style.background = l.color; // a language colour from GitHub is data, not theme
    langBar.append(seg);
  }
  const head = h("header", { class: "poster-head" }, h("span", { class: "wordmark", text: "Orbyn Recap" }), h("span", { class: "mono", text: String(r.year) }));
  const name = h("h2", { class: "display", text: r.name ?? `@${r.login}` });
  const persona = h("p", { class: "poster-persona", text: r.persona.title });
  const poster = h("article", { class: "poster" }, head, name, persona, grid, s, langBar);

  const status = h("p", { class: "status caption", attrs: { role: "status" } });
  const save = h("button", { class: "btn btn-primary", text: "Save image", attrs: { type: "button" } });
  const copy = h("button", { class: "btn btn-ghost", text: "Copy link", attrs: { type: "button" } });
  const again = h("button", { class: "btn btn-ghost", text: "Watch again", attrs: { type: "button" } });
  const other = h("button", { class: "btn btn-ghost", text: "Try another name", attrs: { type: "button" } });
  const bar = h("div", { class: "actions" }, save, copy, again, other);

  save.addEventListener("click", async () => {
    status.textContent = "Drawing the poster.";
    try {
      const blob = await renderPoster(r);
      const a = h("a", { attrs: { href: URL.createObjectURL(blob), download: `orbyn-recap-${r.login}-${r.year}.png` } });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status.textContent = "Saved.";
    } catch {
      status.textContent = "We couldn't draw the image. Try again.";
    }
  });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = "Link copied.";
    } catch {
      status.textContent = location.href; // clipboard blocked: show it so it can be copied by hand
    }
  });
  again.addEventListener("click", actions.replay);
  other.addEventListener("click", actions.restart);

  return {
    id: "summary",
    label: "Summary",
    duration: 0,
    spread: 520,
    el: h("section", { class: "scene scene-summary", attrs: { "aria-label": "Summary" } }, poster, bar, status),
    targets: () => layout.calendar(r, boxOf(s)),
    play() {
      rise(poster, 0);
      riseAll([...grid.children], 160, 60);
      riseAll([...bar.children], 360, 60);
    },
  };
}

/** Draws the 1080×1350 poster in the current theme's page and ink. Geist, flat cells, no stars. */
async function renderPoster(r: Recap): Promise<Blob> {
  const root = getComputedStyle(document.documentElement);
  const token = (name: string) => root.getPropertyValue(name).trim();
  const sans = getComputedStyle(document.body).fontFamily;
  const mono = token("--font-mono");
  await Promise.all([document.fonts.load(`500 64px ${sans}`), document.fonts.load(`400 26px ${mono}`)]);

  const W = 1080;
  const H = 1350;
  const M = 80;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable");

  ctx.fillStyle = token("--th-bg-page");
  ctx.fillRect(0, 0, W, H);
  const heading = token("--th-text-heading");
  const muted = token("--th-text-muted");
  const body = token("--th-text-body");
  const [ir, ig, ib] = cssRgb(token("--cell-ink"));
  const ghost = Number(token("--cell-ghost-alpha")) || 0.08;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = heading;
  ctx.font = `500 34px ${sans}`;
  ctx.fillText("Orbyn Recap", M, 118);
  ctx.fillStyle = muted;
  ctx.font = `400 28px ${mono}`;
  ctx.textAlign = "right";
  ctx.fillText(String(r.year), W - M, 118);
  ctx.textAlign = "left";

  ctx.fillStyle = heading;
  ctx.font = `500 104px ${sans}`;
  ctx.letterSpacing = "-3.6px";
  ctx.fillText(fit(ctx, r.name ?? `@${r.login}`, W - M * 2), M, 290);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = body;
  ctx.font = `500 48px ${sans}`;
  ctx.fillText(r.persona.title, M, 366);

  stats(r).forEach(([label, value], i) => {
    const x = M + (i % 2) * 470;
    const y = 540 + Math.floor(i / 2) * 170;
    ctx.fillStyle = heading;
    ctx.font = `500 68px ${sans}`;
    ctx.letterSpacing = "-2px";
    ctx.fillText(fit(ctx, value, 430), x, y);
    ctx.letterSpacing = "0px";
    ctx.fillStyle = muted;
    ctx.font = `400 28px ${sans}`;
    ctx.fillText(label, x, y + 44);
  });

  // The calendar, in the same four ink levels as the site.
  const levels = layout.levels(r);
  const first = r.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((r.calendar.length + first) / 7);
  const pitch = (W - M * 2) / weeks;
  const size = pitch * 0.8;
  r.calendar.forEach((_, i) => {
    const idx = i + first;
    const level = levels[i]!;
    ctx.fillStyle = `rgba(${ir},${ig},${ib},${level === 0 ? ghost : INK[level - 1]})`;
    ctx.beginPath();
    ctx.roundRect(M + Math.floor(idx / 7) * pitch, 1010 + (idx % 7) * pitch, size, size, size * 0.24);
    ctx.fill();
  });

  // Language bar: flat segments.
  const barTop = 1010 + pitch * 7 + 36;
  const total = r.languages.reduce((a, l) => a + l.share, 0) || 1;
  let x = M;
  for (const l of r.languages) {
    const w = (l.share / total) * (W - M * 2);
    ctx.fillStyle = l.color;
    ctx.fillRect(x, barTop, Math.max(0, w - 2), 16);
    x += w;
  }
  ctx.fillStyle = muted;
  ctx.font = `400 26px ${mono}`;
  ctx.fillText(`@${r.login}`, M, H - 70);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
