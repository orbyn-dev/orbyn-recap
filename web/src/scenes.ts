// The story's scenes before the summary. Each holds at most an eyebrow, one
// statement, the field and one caption. `targets` reads the slot's rectangle and
// says where every day goes; `place` puts labels at the real coordinates of the
// cells; `play` starts the text.

import { isSample, type Recap } from "./api";
import { MONTHS, MONTHS_LONG, MOTION, WEEKDAYS, countUp, h, odometer, prettyDate, rise, riseAll } from "./anim";
import { DEFAULT_VIEW, type Field, type Target } from "./field";
import * as layout from "./layouts";
import { boxOf, calendarGeom } from "./layouts";

export interface Scene {
  id: string;
  /** Accessible name for the progress segment. */
  label: string;
  /** Milliseconds before auto-advance; 0 waits for input. */
  duration: number;
  /** Wave spread for the cells, in ms. */
  spread: number;
  /** Wave order of each cell, 0 to 1; defaults to day order. */
  rank?: (i: number) => number;
  el: HTMLElement;
  /** Where each day goes, from the slots' current rectangles. */
  targets(): Target[];
  /** Puts labels at cell coordinates; called after every layout change. */
  place?(): void;
  play(): void;
  /** Set once the person touches an interactive field: auto-advance stops. */
  interacted?: boolean;
}

export const fmt = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const shareLabel = (pct: number) => (pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`);

function section(id: string, label: string, ...children: Node[]): HTMLElement {
  return h("section", { class: `scene scene-${id}`, attrs: { "aria-label": label } }, ...children);
}

/** The element the canvas reads its rectangle from. Text never sits inside it. */
export function slot(description: string, cls = ""): HTMLDivElement {
  return h("div", { class: `slot ${cls}`.trim(), attrs: { role: "img", "aria-label": description } });
}

const eyebrow = (text: string) => h("p", { class: "eyebrow", text });
const headline = (text: string) => h("h2", { class: "headline", text });
const caption = (text: string) => h("p", { class: "caption", text });

/** A layer of labels in viewport coordinates, under the field. */
export function marksLayer(): HTMLElement {
  return h("div", { class: "marks", attrs: { "aria-hidden": "true" } });
}

type Anchor = "c" | "l" | "r";

export function mark(layer: HTMLElement, text: string, x: number, y: number, opts: { anchor?: Anchor; cls?: string } = {}): HTMLElement {
  const el = h("span", { class: `mark m-${opts.anchor ?? "c"} ${opts.cls ?? ""}`.trim(), text });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer.append(el);
  return el;
}

function leader(layer: HTMLElement, x: number, yFrom: number, yTo: number) {
  const el = h("i", { class: "leader" });
  el.style.left = `${x}px`;
  el.style.top = `${Math.min(yFrom, yTo)}px`;
  el.style.height = `${Math.abs(yTo - yFrom)}px`;
  layer.append(el);
}

const empty = (r: Recap) => r.totals.contributions === 0;
const AXIS_GAP = 8;

function hello(r: Recap): Scene {
  const e = eyebrow(isSample(r) ? `Sample data · ${r.year}` : `@${r.login} · ${r.year} on GitHub`);
  const title = h("h1", { class: "display", text: r.name ?? `@${r.login}` });
  const s = slot("Twelve month grids like a wall calendar, one square for each day, shaded by how busy it was", "slot-fill");
  const c = caption("Every square is one day of your year.");
  const marks = marksLayer();
  return {
    id: "hello",
    label: "Hello",
    duration: 5600,
    spread: MOTION.spread.hello,
    el: section("hello", "Hello", e, title, s, c, marks),
    targets: () => layout.monthGrids(r, boxOf(s)).targets,
    place() {
      marks.replaceChildren();
      for (const b of layout.monthGrids(r, boxOf(s)).blocks) mark(marks, MONTHS[b.month]!, b.x, b.y + 2, { anchor: "l" });
    },
    play() {
      rise(e, 0);
      rise(title, 90, MOTION.text.titleRise);
      rise(c, 200);
      rise(marks, 300);
    },
  };
}

function total(r: Recap): Scene {
  const fig = h("p", { class: "figure" });
  const s = slot(`Calendar of ${r.year}, one square for each day`, "slot-calendar");
  const c = caption(`contributions in ${r.year} · ${plural(r.active_days, "active day")} · ${plural(r.totals.commits, "commit")}`);
  return {
    id: "total",
    label: "Total",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("total", "Total", fig, s, c),
    targets: () => layout.calendar(r, boxOf(s)),
    play() {
      odometer(fig, r.totals.contributions, 120);
      rise(c, 200);
    },
  };
}

/** The year in depth: a tilted ground plane with a column for each day. Drag, keys and hover work. */
function depth(r: Recap, field: Field): Scene {
  const head = headline("Your year in depth.");
  const s = slot("The year as columns, one for each day, taller on busier days. Drag or use the arrow keys to turn it.", "slot-fill slot-depth");
  s.tabIndex = 0;
  s.dataset.interactive = "1";
  const c = caption("Drag to turn it. Touch a column for its day.");
  const tip = h("p", { class: "tip", attrs: { role: "status" } });
  const el = section("depth", "Your year in depth", head, s, c, tip);
  const scene: Scene = {
    id: "depth",
    label: "In depth",
    duration: 6500,
    spread: MOTION.spread.default,
    el,
    targets: () => layout.depthTargets(r, boxOf(s)),
    play() {
      field.setView(DEFAULT_VIEW);
      rise(head, 0);
      rise(c, 160);
    },
  };

  const touched = () => {
    scene.interacted = true;
  };
  const show = (x: number, y: number) => {
    const i = field.pick(x, y);
    const day = i === null ? undefined : r.calendar[i];
    const at = i === null ? null : field.anchor(i);
    if (!day || !at) {
      tip.classList.remove("on");
      return;
    }
    tip.textContent = `${WEEKDAYS[day.weekday]!.slice(0, 3)}, ${prettyDate(day.date)} · ${fmt(day.count)}`;
    tip.style.left = `${at.x}px`;
    tip.style.top = `${at.y - 10}px`;
    tip.classList.add("on");
  };

  let drag: { x: number; y: number; moved: boolean } | null = null;
  s.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: false };
    s.setPointerCapture(e.pointerId);
    touched();
  });
  s.addEventListener("pointermove", (e) => {
    if (!drag) return show(e.clientX, e.clientY);
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    tip.classList.remove("on");
    const v = field.getView();
    field.setView({ yaw: v.yaw + dx * 0.35, pitch: v.pitch + dy * 0.25 });
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const release = (e: PointerEvent) => {
    if (!drag) return;
    const tapped = !drag.moved;
    drag = null;
    if (tapped) show(e.clientX, e.clientY);
    else field.snapYaw();
  };
  s.addEventListener("pointerup", release);
  s.addEventListener("pointercancel", release);
  s.addEventListener("pointerleave", () => {
    if (!drag) tip.classList.remove("on");
  });
  s.addEventListener("keydown", (e) => {
    const v = field.getView();
    const step = 10;
    const next =
      e.key === "ArrowLeft" ? { yaw: v.yaw - step } : e.key === "ArrowRight" ? { yaw: v.yaw + step } : e.key === "ArrowUp" ? { pitch: v.pitch + step } : e.key === "ArrowDown" ? { pitch: v.pitch - step } : null;
    if (!next) return;
    e.preventDefault();
    e.stopPropagation(); // arrows turn the view while it has focus; they do not change scene
    touched();
    tip.classList.remove("on");
    field.setView(next);
  });
  return scene;
}

function bars(r: Recap, id: string, label: string, eyebrowText: string, statement: string, stackOf: (r: Recap, b: layout.Box) => layout.Stack, names: string[], best: number): Scene {
  const e = eyebrow(eyebrowText);
  const head = headline(empty(r) ? "Nothing to chart this year." : statement);
  const s = slot(`${names.length} bars, built from the days in each`, "slot-fill");
  const space = h("div", { class: "axis-space" });
  const marks = marksLayer();
  return {
    id,
    label,
    duration: 5600,
    spread: MOTION.spread.default,
    el: section(id, label, e, head, s, space, marks),
    targets: () => stackOf(r, boxOf(s)).targets,
    place() {
      const b = boxOf(s);
      const { columns } = stackOf(r, b);
      marks.replaceChildren();
      columns.forEach((col, i) => mark(marks, names[i]!, col.x, b.y + b.h + AXIS_GAP, { cls: i === best ? "strong" : "" }));
      const top = columns[best];
      if (top && !empty(r)) mark(marks, fmt(top.total), top.x, top.top - 26, { cls: "strong" });
    },
    play() {
      riseAll([e, head], 0);
      rise(marks, 300);
    },
  };
}

const weekdays = (r: Recap) =>
  bars(r, "weekdays", "By weekday", "By weekday", `${WEEKDAYS[layout.argmax(r.weekdays)]}s were your busiest day.`, layout.weekdayStack, WEEKDAYS.map((d) => d.slice(0, 3)), layout.argmax(r.weekdays));

const months = (r: Recap) =>
  bars(r, "months", "By month", "By month", `${MONTHS_LONG[layout.argmax(r.months)]} was your busiest month.`, layout.monthStack, MONTHS.map((m) => m.charAt(0)), layout.argmax(r.months));

function streak(r: Recap): Scene {
  const { days, start, end } = r.longest_streak;
  const e = eyebrow("Longest streak");
  const fig = h("p", { class: "figure" });
  const s = slot("The calendar with the longest streak and the busiest day lit", "slot-calendar slot-annotated");
  const c = caption(days > 0 ? (days === 1 ? "day in a row" : "days in a row") : "No streak this year.");
  const marks = marksLayer();
  return {
    id: "streak",
    label: "Longest streak",
    duration: 6000,
    spread: MOTION.spread.default,
    el: section("streak", "Longest streak", e, fig, s, c, marks),
    targets: () => layout.streak(r, boxOf(s)),
    place() {
      marks.replaceChildren();
      const b = boxOf(s);
      const g = calendarGeom(r, b);
      const idxOf = (date: string | null) => (date ? r.calendar.findIndex((d) => d.date === date) : -1);
      const below = g.bounds.y + g.bounds.h + AXIS_GAP;
      const i0 = idxOf(start);
      const i1 = idxOf(end);
      if (days > 0 && i0 >= 0 && i1 >= 0) {
        const a = g.at(i0).x;
        const z = g.at(i1).x;
        const tight = z - a < 84;
        // Dates stay inside the stage. A short streak puts its end date on a second row.
        mark(marks, prettyDate(start!), Math.max(a, b.x), below, { anchor: tight || a - b.x < 36 ? "l" : "c", cls: "strong" });
        if (days > 1) mark(marks, prettyDate(end!), z, below + (tight ? 22 : 0), { anchor: tight ? "l" : "c", cls: "strong" });
      }
      const busy = r.busiest_day;
      const bi = busy ? idxOf(busy.date) : -1;
      if (busy && bi >= 0) {
        const p = g.at(bi);
        const reach = (g.size * 1.7) / 2;
        const x = Math.min(Math.max(p.x, b.x + 70), b.x + b.w - 70);
        const labelY = g.bounds.y - 46;
        mark(marks, `${prettyDate(busy.date)} · ${fmt(busy.count)}`, x, labelY, { cls: "hl" });
        leader(marks, p.x, labelY + 24, p.y - reach);
      }
    },
    play() {
      rise(e, 0);
      odometer(fig, days, 80);
      rise(c, 160);
      rise(marks, 360);
    },
  };
}

function languages(r: Recap): Scene {
  const top = r.languages[0];
  const e = eyebrow("Languages");
  const head = headline(top ? `Mostly ${top.name}.` : "No language data this year.");
  const s = slot("Days regrouped into blocks, one block of colour for each language", "slot-waffle");
  const space = h("div", { class: "labels-space" });
  const marks = marksLayer();
  return {
    id: "languages",
    label: "Languages",
    duration: 6200,
    spread: MOTION.spread.languages,
    el: section("languages", "Languages", e, head, s, space, marks),
    targets: () => layout.waffle(r, boxOf(s)),
    place() {
      marks.replaceChildren();
      const spots = layout.waffleLabels(r, boxOf(s));
      // Names sit under their block; a name that would touch its neighbour drops a row.
      const rowEnd: number[] = [];
      r.languages.forEach((lang, i) => {
        const spot = spots[i]!;
        const text = `${lang.name} ${shareLabel(lang.share)}`;
        const half = text.length * 4.6;
        let row = rowEnd.findIndex((end) => spot.x - half >= end + 10);
        if (row < 0) row = rowEnd.length < 3 ? rowEnd.length : 0;
        rowEnd[row] = spot.x + half;
        const el = mark(marks, text, spot.x, spot.bottom + 14 + row * 24, { cls: "strong dotted" });
        el.style.setProperty("--dot", lang.color); // a language colour from GitHub is data, not theme
      });
    },
    play() {
      riseAll([e, head], 0);
      rise(marks, 300);
    },
  };
}

function together(r: Recap): Scene {
  const e = eyebrow("With others");
  const stats = h("div", { class: "stats" });
  const nums: [HTMLElement, number][] = [];
  const slots: HTMLElement[] = [];
  for (const [label, value] of [
    ["Pull requests", r.totals.pull_requests],
    ["Reviews", r.totals.reviews],
    ["Issues", r.totals.issues],
  ] as const) {
    const num = h("p", { class: "stat-num" });
    const grid = slot(`${label}: ${fmt(value)}, drawn as squares`, "stat-slot");
    nums.push([num, value]);
    slots.push(grid);
    stats.append(h("div", { class: "stat" }, num, h("p", { class: "caption", text: label }), grid));
  }
  const c = caption("");
  const counts = [r.totals.pull_requests, r.totals.reviews, r.totals.issues];
  const unitOf = () => layout.unitGrids(counts, slots.map(boxOf), r.calendar.length);
  return {
    id: "together",
    label: "With others",
    duration: 5600,
    spread: MOTION.spread.default,
    el: section("together", "With others", e, stats, c),
    targets: () => unitOf().targets,
    place() {
      const { unit } = unitOf();
      c.textContent = `Each square is ${unit === 1 ? "one" : fmt(unit)} pull ${unit === 1 ? "request" : "requests"}, ${unit === 1 ? "review or issue" : "reviews or issues"}.`;
    },
    play() {
      rise(e, 0);
      riseAll([...stats.children], 60, 100);
      nums.forEach(([el, v], i) => countUp(el, v, 200 + i * 100));
      rise(c, 400);
    },
  };
}

function repositories(r: Recap): Scene {
  const e = eyebrow("Repositories");
  const head = headline(r.top_repos.length ? "Where your commits went." : "No repository commits this year.");
  const list = h("ol", { class: "repos" });
  const bars: HTMLElement[] = [];
  for (const repo of r.top_repos) {
    const bar = h("div", { class: "repo-bar", attrs: { "aria-hidden": "true" } });
    bars.push(bar);
    const name = repo.private ? "Private repository" : repo.name;
    const meta = repo.private ? "" : [repo.language ?? "No language", plural(repo.stars, "star")].join(" · ");
    list.append(h("li", { class: "repo" }, h("div", { class: "repo-id" }, h("span", { class: "repo-name", text: name }), h("span", { class: "caption", text: meta })), bar));
  }
  const marks = marksLayer();
  return {
    id: "repositories",
    label: "Repositories",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("repositories", "Repositories", e, head, list, marks),
    targets: () => layout.repoBars(r, bars.map(boxOf)),
    place() {
      marks.replaceChildren();
      layout.repoRuns(r, bars.map(boxOf)).forEach((run, i) => mark(marks, fmt(r.top_repos[i]!.commits), run.end + 10, run.y - 11, { anchor: "l", cls: "strong" }));
    },
    play() {
      riseAll([e, head], 0);
      riseAll([...list.children], 140, 70);
      rise(marks, 360);
    },
  };
}

function persona(r: Recap): Scene {
  const e = eyebrow(`${r.year} in one word`);
  const title = h("h2", { class: "display", text: r.persona.title });
  const line = h("p", { class: "persona-line", text: r.persona.line });
  const s = slot("Every day of the year sorted from busiest to quietest in one square grid, the busiest day lit", "slot-sorted");
  const c = caption(`Your ${r.calendar.length} days, busiest first.`);
  const words = h("div", { class: "persona-words" }, e, title, line);
  const field = h("div", { class: "persona-field" }, s, c);
  return {
    id: "persona",
    label: "Persona",
    duration: 7000,
    spread: MOTION.spread.persona,
    el: section("persona", "Persona", words, field),
    targets: () => layout.sorted(r, boxOf(s)),
    play() {
      rise(e, 200);
      rise(title, 300, MOTION.text.titleRise);
      rise(line, 420);
      rise(c, 520);
    },
  };
}

export function sceneFactories(r: Recap, field: Field): (() => Scene)[] {
  return [hello, total, (x: Recap) => depth(x, field), weekdays, months, streak, languages, together, repositories, persona].map((make) => () => make(r));
}
