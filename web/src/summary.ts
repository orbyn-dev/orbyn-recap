// The last scene: a poster of the year, downloadable as a PNG drawn on canvas.

import type { Recap } from "./api";
import { EASE, MONTHS, WEEKDAYS, animate, h } from "./anim";
import type { Scene } from "./scenes";

const fmt = (n: number) => n.toLocaleString("en-US");

function stats(r: Recap): [string, string][] {
  const peak = r.months.indexOf(Math.max(...r.months));
  const best = r.weekdays.indexOf(Math.max(...r.weekdays));
  return [
    ["Contributions", fmt(r.totals.contributions)],
    ["Longest streak", `${fmt(r.longest_streak.days)} days`],
    ["Top language", r.languages[0]?.name ?? "None"],
    ["Peak month", MONTHS[peak] ?? "None"],
    ["Best day", WEEKDAYS[best] ?? "None"],
    ["Pull requests", fmt(r.totals.pull_requests)],
  ];
}

export function summaryScene(r: Recap, actions: { replay(): void; restart(): void }): Scene {
  const grid = h("dl", { class: "poster-stats" });
  for (const [k, v] of stats(r)) grid.append(h("div", {}, h("dt", { text: k }), h("dd", { text: v })));
  const langBar = h("div", { class: "poster-langs", attrs: { "aria-hidden": "true" } });
  for (const l of r.languages) {
    const seg = h("span");
    seg.style.flex = String(l.share);
    seg.style.background = l.color;
    langBar.append(seg);
  }
  const poster = h(
    "article",
    { class: "poster" },
    h(
      "header",
      {},
      h("span", { class: "poster-brand", text: "Orbyn Recap" }),
      h("span", { class: "poster-year", text: String(r.year) }),
    ),
    h("h2", { class: "poster-name", text: r.name ?? `@${r.login}` }),
    h("p", { class: "poster-persona", text: r.persona.title }),
    grid,
    langBar,
  );

  const status = h("p", { class: "status", attrs: { role: "status" } });
  const download = h("button", { class: "btn primary", text: "Save image" });
  const share = h("button", { class: "btn", text: "Copy link" });
  const replay = h("button", { class: "btn ghost", text: "Watch again" });
  const another = h("button", { class: "btn ghost", text: "Try another name" });
  download.addEventListener("click", async () => {
    status.textContent = "Drawing your poster…";
    const blob = await renderPoster(r);
    const a = h("a", { attrs: { href: URL.createObjectURL(blob), download: `orbyn-recap-${r.login}-${r.year}.png` } });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status.textContent = "Saved.";
  });
  share.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = "Link copied.";
    } catch {
      status.textContent = location.href;
    }
  });
  replay.addEventListener("click", actions.replay);
  another.addEventListener("click", actions.restart);

  const el = h(
    "section",
    { class: "scene scene-summary" },
    poster,
    h("div", { class: "actions" }, download, share, replay, another),
    status,
  );
  return {
    id: "summary",
    accent: "#b8a6ff",
    duration: 0,
    el,
    play(sky) {
      animate(
        poster,
        [
          { transform: "perspective(1200px) rotateX(40deg) translateY(120px) scale(.8)", opacity: 0 },
          { transform: "perspective(1200px) rotateX(0) translateY(0) scale(1)", opacity: 1 },
        ],
        { duration: 1300, easing: EASE.pop },
      );
      [...grid.children].forEach((c, i) =>
        animate(c, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], {
          delay: 600 + i * 80,
          duration: 700,
        }),
      );
      [...el.querySelectorAll(".actions .btn")].forEach((b, i) =>
        animate(b, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], {
          delay: 1100 + i * 90,
          duration: 700,
        }),
      );
      setTimeout(() => {
        const box = poster.getBoundingClientRect();
        sky.burst(box.left + box.width / 2, box.top + 40, r.languages.map((l) => l.color).concat("#ffffff"), 60);
      }, 900);
    },
  };
}

/** Draws a 1080×1350 poster. Fonts are the page's own, already loaded. */
async function renderPoster(r: Recap): Promise<Blob> {
  await document.fonts.ready;
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0d0b1f");
  bg.addColorStop(1, "#051a1a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Deterministic stars so every save looks the same.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`;
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, rnd() * 1.6 + 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Orbit rings in the corner.
  ctx.strokeStyle = "rgba(184,166,255,.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(W - 160, 180, 120 + i * 50, 44 + i * 18, -0.4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#b8a6ff";
  ctx.beginPath();
  ctx.arc(W - 160, 180, 22, 0, Math.PI * 2);
  ctx.fill();

  const sans = '"Geist Variable", system-ui, sans-serif';
  const mono = '"JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#cfc6ff";
  ctx.font = `500 30px ${mono}`;
  ctx.fillText(`ORBYN RECAP · ${r.year}`, 80, 110);
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 92px ${sans}`;
  ctx.fillText(fit(ctx, r.name ?? `@${r.login}`, W - 160), 80, 300);
  ctx.fillStyle = "#7ee0c8";
  ctx.font = `500 48px ${sans}`;
  ctx.fillText(r.persona.title, 80, 380);

  stats(r).forEach(([k, v], i) => {
    const x = 80 + (i % 2) * 470;
    const y = 520 + Math.floor(i / 2) * 170;
    ctx.fillStyle = "rgba(255,255,255,.55)";
    ctx.font = `400 28px ${mono}`;
    ctx.fillText(k.toUpperCase(), x, y);
    ctx.fillStyle = "#ffffff";
    ctx.font = `600 64px ${sans}`;
    ctx.fillText(fit(ctx, v, 420), x, y + 72);
  });

  // Mini calendar.
  const max = Math.max(1, ...r.calendar.map((d) => d.count));
  const first = r.calendar[0]?.weekday ?? 0;
  const cell = 15;
  r.calendar.forEach((d, i) => {
    const idx = i + first;
    const x = 80 + Math.floor(idx / 7) * (cell + 3);
    const y = 1040 + (idx % 7) * (cell + 3);
    const level = d.count === 0 ? 0 : Math.ceil((d.count / max) * 4);
    ctx.fillStyle = level === 0 ? "rgba(255,255,255,.07)" : `rgba(126,224,200,${0.25 + level * 0.19})`;
    ctx.beginPath();
    ctx.roundRect(x, y, cell, cell, 3);
    ctx.fill();
  });
  // Language bar.
  let x = 80;
  const barW = W - 160;
  for (const l of r.languages) {
    const w = (l.share / 100) * barW;
    ctx.fillStyle = l.color;
    ctx.fillRect(x, 1210, w, 18);
    x += w;
  }
  ctx.fillStyle = "rgba(255,255,255,.5)";
  ctx.font = `400 26px ${mono}`;
  ctx.fillText(`@${r.login}`, 80, 1290);
  return new Promise((resolve) => c.toBlob((b) => resolve(b!), "image/png"));
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
