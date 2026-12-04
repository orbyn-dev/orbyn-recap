// The story's scenes before the summary. Each holds at most an eyebrow, one
// statement, the field and one caption. `targets` reads the slot's rectangle and
// says where every day goes; `place` puts labels at the real coordinates of the
// cells; `play` starts the text.

import type { Recap } from "./api";
import { MONTHS, MONTHS_LONG, MOTION, WEEKDAYS, countUp, fmt, plural, reduced, h, odometer, prettyDate, rise, riseAll } from "./anim";
import type { Field, Target } from "./field";
import { avatarEl, avatarNow, levelsFromImage } from "./avatar";
import * as langRows from "./lang-rows";
import * as layout from "./layouts";
import { boxOf, calendarGeom, layoutBox } from "./layouts";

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
  /** A card the story waits on: no taps, arrow keys or progress move it on (Escape still leaves). */
  hold?: boolean;
}

export { fmt, plural };

/** A repeatable shuffle of 0..n-1 as ranks 0..1, so the same year always regroups the same way. */
export function shuffledRank(n: number, seed: number): (i: number) => number {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const pos = new Array<number>(n);
  order.forEach((cell, k) => (pos[cell] = k));
  return (i) => (pos[i] ?? 0) / Math.max(1, n - 1);
}

function section(id: string, label: string, ...children: Node[]): HTMLElement {
  return h("section", { class: `scene scene-${id}`, attrs: { "aria-label": label } }, ...children);
}

/** The element the canvas reads its rectangle from. Text never sits inside it. */
export function slot(description: string, cls = ""): HTMLDivElement {
  // A calendar or another dense grid of day cells: the ambient grid keeps out of it.
  const clear = /\bclear\b/.test(cls);
  return h("div", { class: `slot ${cls}`.trim(), attrs: { role: "img", "aria-label": description, ...(clear ? { "data-clear": "" } : {}) } });
}

/**
 * Fit, not fill: the slot takes the room the words leave, then shrinks to the size its field draws at,
 * so the words and the field centre together as one block. Called before the slot is read.
 */
export function fit(s: HTMLElement, natural: (room: { w: number; h: number }) => { w: number; h: number }, host?: HTMLElement): void {
  // `host` is a wrapper that grows to the room while measuring and sits at its content's size after.
  host?.classList.add("fit-measure");
  s.classList.add("slot-measure");
  s.style.width = "";
  s.style.height = "";
  const room = { w: s.offsetWidth, h: s.offsetHeight };
  s.classList.remove("slot-measure");
  host?.classList.remove("fit-measure");
  const n = natural(room);
  s.style.width = `${Math.round(n.w)}px`;
  s.style.height = `${Math.round(n.h)}px`;
}

/** The two half-year labels live inside the calendar's slot, at its cell rows, so the clear area covers them. */
export function halfLabels(s: HTMLElement, y: layout.Year, halves: boolean) {
  s.querySelectorAll(".half-label").forEach((n) => n.remove());
  if (!halves) return;
  const g = calendarGeom(y, { x: 0, y: 0, w: s.offsetWidth, h: s.offsetHeight }, { halves: true });
  for (const l of g.labels) {
    const el = h("span", { class: "half-label", text: l.text, attrs: { "aria-hidden": "true" } });
    el.style.left = `${l.dx}px`;
    el.style.top = `${l.dy}px`;
    s.append(el);
  }
}

/** A calendar slot measured against the room the words leave. On phones the year is two stacked half-years. */
export function fitCalendar(s: HTMLElement, y: layout.Year): boolean {
  const halves = layout.onPhone();
  fit(s, (room) => layout.calendarSize(y, room, halves));
  halfLabels(s, y, halves);
  return halves;
}

/** A calendar slot sized by the width it is given (landing, compare): on phones two stacked half-years, else the CSS decides. */
export function fitCalendarWidth(s: HTMLElement, y: layout.Year): boolean {
  const halves = layout.onPhone();
  if (halves) {
    const w = (s.parentElement ?? s).clientWidth;
    const n = layout.calendarSize(y, { w, h: 9999 }, true);
    s.style.width = `${Math.round(n.w)}px`;
    s.style.height = `${Math.round(n.h)}px`;
  } else if (s.classList.contains("slot-fit")) {
    const w = (s.parentElement ?? s).clientWidth;
    const n = layout.calendarSize(y, { w, h: w });
    s.style.width = `${Math.round(n.w)}px`;
    s.style.height = `${Math.round(n.h)}px`;
  } else {
    s.style.width = "";
    s.style.height = "";
  }
  halfLabels(s, y, halves);
  return halves;
}

const eyebrow = (text: string) => h("p", { class: "eyebrow", text });
const headline = (text: string) => h("h2", { class: "headline", text });
const caption = (text: string) => h("p", { class: "caption", text });

/** A layer of labels in viewport coordinates, under the field. */
export function marksLayer(): HTMLElement {
  return h("div", { class: "marks", attrs: { "aria-hidden": "true" } });
}

type Anchor = "c" | "l" | "r";

/** `above` hangs the label up from y, so y is the edge it must clear: 8px of gap is the caller's to leave. */
export function mark(layer: HTMLElement, text: string, x: number, y: number, opts: { anchor?: Anchor; cls?: string; above?: boolean } = {}): HTMLElement {
  const el = h("span", { class: `mark m-${opts.anchor ?? "c"} ${opts.cls ?? ""} ${opts.above ? "up" : ""}`.trim(), text });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer.append(el);
  // A label never leaves the screen: slide it back in when its anchor would push it past an edge.
  const r = el.getBoundingClientRect();
  if (r.width > 0) {
    const room = document.documentElement.clientWidth - 8;
    if (r.right > room) el.style.left = `${x - (r.right - room)}px`;
    else if (r.left < 8) el.style.left = `${x + (8 - r.left)}px`;
  }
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

/** How long the face holds before the days leave it for the month grids. */
const FACE_HOLD_MS = 1400;
const FACE_N = 19;

function hello(r: Recap, field: Field): Scene {
  const e = eyebrow(`@${r.login} · ${r.year} on GitHub`);
  const title = h("h1", { class: "display", text: r.name ?? `@${r.login}` });
  const pic = avatarEl(r, 88);
  pic.classList.add("avatar-hello");
  const who = h("div", { class: "hello-name" }, pic, title);
  const s = slot("Twelve month grids like a wall calendar, one square for each day, shaded by how busy it was", "slot-fit clear");
  const c = caption("Every square is one day of your year. The stronger the square, the busier the day.");
  const marks = marksLayer();
  // The face first, drawn in the days, when the picture is ready and motion is allowed.
  const img = avatarNow(r);
  const face = !reduced() && img !== undefined ? levelsFromImage(img, r, FACE_N) : null;
  let phase: "face" | "months" = face ? "face" : "months";
  const el = section("hello", "Hello", e, who, s, c, marks);
  const fitSlot = () => fit(s, (room) => layout.monthMetrics(room) && { w: layout.monthMetrics(room).totalW, h: layout.monthMetrics(room).totalH });
  const months = () => {
    fitSlot();
    return layout.monthGrids(r, boxOf(s)).targets;
  };
  if (face) pic.style.opacity = "0";
  return {
    id: "hello",
    label: "Hello",
    duration: face ? 5600 + FACE_HOLD_MS : 5600,
    spread: phase === "face" ? 520 : MOTION.spread.hello,
    el,
    targets: () => {
      const m = months(); // the slot is always the month grids' size, so the words never move when the face gives way
      return phase === "face" ? layout.portrait(face!, FACE_N, boxOf(s), r.calendar.length) : m;
    },
    place() {
      marks.replaceChildren();
      if (phase === "face") return;
      const g = layout.monthGrids(r, boxOf(s));
      if (g.labels) for (const b of g.blocks) mark(marks, MONTHS[b.month]!, b.x, b.y + 2, { anchor: "l" });
    },
    play() {
      rise(e, 0);
      rise(title, 90, MOTION.text.titleRise);
      rise(c, 200);
      if (!face) return void rise(marks, 300);
      marks.style.opacity = "0";
      window.setTimeout(() => {
        if (!el.isConnected || el.classList.contains("leaving")) return;
        phase = "months";
        field.to(months(), { spread: MOTION.spread.hello });
        this.place?.();
        pic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: "both" });
        pic.style.opacity = "";
        marks.style.opacity = "";
        rise(marks, 200);
      }, FACE_HOLD_MS);
    },
  };
}

function total(r: Recap): Scene {
  const fig = h("p", { class: "figure" });
  const s = slot(`Calendar of ${r.year}, one square for each day`, "slot-fit clear");
  const c = caption(`contributions in ${r.year} · ${plural(r.active_days, "active day")} · ${plural(r.totals.commits, "commit")}`);
  return {
    id: "total",
    label: "Total",
    duration: 6200,
    spread: MOTION.maxSpread, // the cells light in day order and finish with the odometer
    el: section("total", "Total", fig, s, c),
    targets: () => {
      const halves = fitCalendar(s, r);
      return layout.calendar(r, boxOf(s), { halves });
    },
    play() {
      odometer(fig, r.totals.contributions, 120);
      rise(c, 200);
    },
  };
}

function bars(r: Recap, id: string, label: string, eyebrowText: string, statement: string, stackOf: (r: Recap, b: layout.Box) => layout.Stack, names: string[], best: number): Scene {
  const e = eyebrow(eyebrowText);
  const head = headline(empty(r) ? "Nothing to chart this year." : statement);
  const s = slot(`${names.length} bars, built from the days in each`, "slot-fit slot-bars");
  const space = h("div", { class: "axis-space" });
  const marks = marksLayer();
  return {
    id,
    label,
    duration: 5600,
    spread: MOTION.spread.default,
    el: section(id, label, e, head, s, space, marks),
    targets: () => {
      fit(s, (room) => ({ w: room.w, h: Math.min(room.h, Math.max(220, room.w * 0.32)) }));
      return stackOf(r, boxOf(s)).targets;
    },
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
  const s = slot("The calendar with the longest streak and the busiest day lit", "slot-fit slot-annotated clear");
  let pinged = false;
  let halves = false;
  // The lede belongs with the figure: eyebrow, the number, then what it counts, with the dates.
  const c = h("p", { class: "lede", text: days > 0 ? `${days === 1 ? "day in a row" : "days in a row"} · ${prettyDate(start!)}${days > 1 ? ` to ${prettyDate(end!)}` : ""}` : "No streak this year." });
  const marks = marksLayer();
  return {
    id: "streak",
    label: "Longest streak",
    duration: 6000,
    spread: MOTION.spread.default,
    el: section("streak", "Longest streak", e, fig, c, s, marks),
    targets: () => {
      halves = fitCalendar(s, r);
      return layout.streak(r, boxOf(s), halves);
    },
    place() {
      marks.replaceChildren();
      const b = boxOf(s);
      const g = calendarGeom(r, b, { halves });
      const idxOf = (date: string | null) => (date ? r.calendar.findIndex((d) => d.date === date) : -1);
      const below = g.bounds.y + g.bounds.h + AXIS_GAP;
      const clampX = (x: number) => Math.min(Math.max(x, b.x + 72), b.x + b.w - 72);
      const i0 = idxOf(start);
      const i1 = idxOf(end);
      if (days > 0 && i0 >= 0 && i1 >= 0) {
        const a = g.at(i0).x;
        const z = g.at(i1).x;
        // Dates stay inside the stage, both on one line at their real x. The end date drops to a second row only if the two would touch.
        const first = mark(marks, prettyDate(start!), Math.max(a, b.x), below, { anchor: a - b.x < 36 ? "l" : "c", cls: "strong" });
        if (days > 1) {
          const second = mark(marks, prettyDate(end!), z, below, { anchor: "c", cls: "strong" });
          if (first.getBoundingClientRect().right + 10 > second.getBoundingClientRect().left) {
            second.remove();
            mark(marks, prettyDate(end!), z, below + 22, { anchor: "l", cls: "strong" });
          }
        }
      }
      const busy = r.busiest_day;
      const bi = busy ? idxOf(busy.date) : -1;
      if (busy && bi >= 0) {
        const p = g.at(bi);
        const reach = (g.size * 1.7) / 2;
        const x = Math.min(Math.max(p.x, b.x + 70), b.x + b.w - 70);
        const labelY = g.bounds.y - 46;
        if (halves) {
          // Phones: the label sits in the busiest day's half-year label row, over its real column.
          const row = g.rowTops[g.at(bi).y > g.rowTops[1]! ? 1 : 0]! - 22 + 4;
          mark(marks, `${prettyDate(busy.date)} · ${fmt(busy.count)}`, Math.max(clampX(p.x), b.x + 120), row, { cls: "hl" });
        } else {
          mark(marks, `${prettyDate(busy.date)} · ${fmt(busy.count)}`, x, labelY, { cls: "hl" });
          leader(marks, p.x, labelY + 24, p.y - reach);
        }
        if (!pinged && !reduced()) {
          // One ping from the busiest day once the cells have landed, then it stays still.
          pinged = true;
          const ring = h("i", { class: "ping" });
          ring.style.left = `${p.x}px`;
          ring.style.top = `${p.y}px`;
          ring.style.width = ring.style.height = `${g.size * 1.7}px`;
          marks.append(ring);
          ring.animate([{ opacity: 0.9, transform: "translate(-50%, -50%) scale(1)" }, { opacity: 0, transform: "translate(-50%, -50%) scale(3)" }], { delay: 1100, duration: 700, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" });
        }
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
  const rows = langRows.rowsOf(r);
  const view = langRows.rowsEl(rows);
  return {
    id: "languages",
    label: "Languages",
    duration: 6200,
    spread: MOTION.spread.languages,
    rank: shuffledRank(r.calendar.length, r.year), // cells leave in a shuffle, so the regrouping reads as sorting
    el: section("languages", "Languages", e, head, view.el),
    targets: () => langRows.langRuns(rows, view.tracks.map(layoutBox), r.calendar.length),
    play() {
      riseAll([e, head], 0);
      riseAll([...view.el.children], 140, 70);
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
    targets: () => {
      // Fit, not fill: each grid takes the height its rows need, so the caption sits right under the tallest.
      slots.forEach((g) => (g.style.height = ""));
      const { rows, pitch } = unitOf();
      slots.forEach((g) => (g.style.height = `${Math.ceil(rows * pitch)}px`));
      // The caption is written here, not after placing, so the scene is fitted with its real height.
      const { unit, targets } = unitOf();
      c.textContent = `Each square is ${unit === 1 ? "one" : fmt(unit)} pull ${unit === 1 ? "request" : "requests"}, ${unit === 1 ? "review or issue" : "reviews or issues"}.`;
      return targets;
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
  const s = slot("Every day of the year sorted from busiest to quietest in one square grid, the busiest day lit", "slot-sorted clear");
  const c = caption(`Your ${r.calendar.length} days, busiest first.`);
  const words = h("div", { class: "persona-words" }, e, title, line);
  // A reserved line above the grid holds the busiest day's label, so it never lands on a cell.
  const field = h("div", { class: "persona-field" }, h("div", { class: "label-line" }), s, c);
  const marks = marksLayer();
  // The grid fills busiest first: a cell's rank is its place in the sorted order.
  const order = r.calendar.map((_, i) => i).sort((a, b) => r.calendar[b]!.count - r.calendar[a]!.count || a - b);
  const place = new Array<number>(order.length);
  order.forEach((day, k) => (place[day] = k));
  return {
    id: "persona",
    label: "Persona",
    duration: 7000,
    spread: MOTION.spread.persona,
    el: section("persona", "Persona", words, field, marks),
    rank: (i) => (place[i] ?? 0) / Math.max(1, order.length - 1),
    targets: () => layout.sorted(r, boxOf(s)),
    place() {
      marks.replaceChildren();
      const busy = r.busiest_day;
      const first = order[0];
      if (!busy || busy.count === 0 || first === undefined) return;
      const t = layout.sorted(r, boxOf(s))[first]!;
      // 8px above the grid's top edge, measured from where the cells will rest.
      const top = Math.min(...layout.sorted(r, boxOf(s)).map((c) => c.y - c.h / 2));
      mark(marks, `${prettyDate(busy.date)} · ${fmt(busy.count)}`, t.x - t.w / 2, top - 8, { anchor: "l", cls: "hl", above: true });
    },
    play() {
      rise(marks, 520);
      rise(e, 200);
      rise(title, 300, MOTION.text.titleRise);
      rise(line, 420);
      rise(c, 520);
    },
  };
}

/** The id of each scene `sceneFactories` makes, in order. */
export const SCENE_IDS = ["hello", "total", "weekdays", "months", "streak", "languages", "together", "repositories", "persona"] as const;

export function sceneFactories(r: Recap, field: Field): (() => Scene)[] {
  return [(x: Recap) => hello(x, field), total, weekdays, months, streak, languages, together, repositories, persona].map((make) => () => make(r));
}
