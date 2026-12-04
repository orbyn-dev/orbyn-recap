// The comparison's scenes. Same contract as the story's: each builds its text and the
// slots the field will fill, `targets` reads the slots' rectangles, `play` starts the text.
// Person A is ink and person B is the highlight in every scene; each name sits next to its colour.

import type { Recap } from "./api";
import { MOTION, WEEKDAYS, MONTHS, prettyDate, h, odometer, rise, riseAll } from "./anim";
import { DEFAULT_VIEW, type Field, type Target } from "./field";
import { argmax, boxOf } from "./layouts";
import { mark, marksLayer, slot, type Scene } from "./scenes";
import {
  display,
  fmt,
  handle,
  languageHeadline,
  leader,
  scorecard,
  sharedLanguages,
  sharedLevels,
  type Pair,
  type Person,
  type ScoreRow,
} from "./compare-data";
import { SLOTS, calendars, columns, monthGridPair, pairedWeekdays, scoreBars, scoreEnds, waffles } from "./compare-layouts";
import { renderComparePoster } from "./compare-poster";
import { themeSwitch } from "./theme";

/** What the player needs beyond a story scene. */
export interface CompareScene extends Scene {
}

export interface FinalActions {
  swap(): void;
  others(): void;
  back(): void;
}

/** Day order within each person's half of the field. */
export const dayRank = (i: number) => (i % SLOTS) / (SLOTS - 1);

function section(id: string, label: string, ...children: Node[]): HTMLElement {
  return h("section", { class: `scene scene-c scene-c-${id}`, attrs: { "aria-label": label } }, ...children);
}
const eyebrow = (text: string) => h("p", { class: "eyebrow", text });
const headline = (text: string) => h("h2", { class: "headline", text });
const lede = (text: string) => h("p", { class: "lede", text });

/** A name next to its colour: ink for A, the highlight for B. */
export function tag(who: Person, r: Recap): HTMLElement {
  return h("span", { class: "who" }, h("i", { class: `who-dot is-${who}`, attrs: { "aria-hidden": "true" } }), h("span", { class: "who-name", text: handle(r) }));
}

/** "More contributions: ● @a" or a plain tie. The fact, never a verdict. */
function moreLine(p: Pair, row: ScoreRow, noun: string): HTMLElement {
  const who = leader(row);
  if (!who) return h("p", { class: "caption cmp-more", text: `Both have ${fmt(row.a)} ${noun}.` });
  const r = who === "a" ? p.a : p.b;
  return h("p", { class: "caption cmp-more" }, `More ${noun}: `, tag(who, r), ` (by ${fmt(Math.abs(row.a - row.b))})`);
}

function faceoff(p: Pair): CompareScene {
  const names = h(
    "h1",
    { class: "headline cmp-names" },
    h("span", { class: "nm nm-a", text: display(p.a) }),
    h("span", { class: "nm-and", text: " and " }),
    h("span", { class: "nm nm-b", text: display(p.b) }),
  );
  const l = lede(`${p.a.year} on GitHub`);
  const sa = slot(`${handle(p.a)}'s year as twelve month grids, one square for each day`, "slot-fill");
  const sb = slot(`${handle(p.b)}'s year as twelve month grids, one square for each day`, "slot-fill");
  const sets = h(
    "div",
    { class: "set-pair" },
    h("div", { class: "set-col" }, h("div", { class: "cmp-row" }, tag("a", p.a)), sa),
    h("div", { class: "set-col" }, h("div", { class: "cmp-row" }, tag("b", p.b)), sb),
  );
  const c = h("p", { class: "caption", text: "Every square is one day, shaded on one scale." });
  const marks = marksLayer();
  const lv = sharedLevels(p);
  return {
    id: "faceoff",
    label: "Face-off",
    duration: 5600,
    spread: MOTION.spread.hello,
    el: section("faceoff", "Face-off", names, l, sets, c, marks),
    rank: dayRank,
    targets: () => monthGridPair(p, lv, boxOf(sa), boxOf(sb)).targets,
    place() {
      const g = monthGridPair(p, lv, boxOf(sa), boxOf(sb));
      marks.replaceChildren();
      for (const blocks of [g.a, g.b]) blocks.forEach((b, m) => mark(marks, MONTHS[m]!, b.x, b.y + 2, { anchor: "l" }));
    },
    play() {
      rise(names, 0, MOTION.text.titleRise);
      riseAll([l, c], 110);
      rise(sets, 110, 0); // the slots inside must not move, or the cells would land 10px off
    },
  };
}

function totals(p: Pair): CompareScene {
  const figA = h("p", { class: "figure cmp-fig" });
  const figB = h("p", { class: "figure cmp-fig" });
  const cols = h(
    "div",
    { class: "fig-pair" },
    h("div", { class: "fig-col is-a" }, figA, tag("a", p.a)),
    h("div", { class: "fig-col is-b" }, figB, tag("b", p.b)),
  );
  const l = lede(`contributions in ${p.a.year}`);
  const sa = slot(`${handle(p.a)}'s calendar, one square for each day`, "slot-calendar");
  const sb = slot(`${handle(p.b)}'s calendar, one square for each day`, "slot-calendar");
  const cals = h("div", { class: "cal-pair" }, sa, sb);
  const c = moreLine(p, scorecard(p)[0]!, "contributions");
  const lv = sharedLevels(p);
  return {
    id: "totals",
    label: "Totals",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("totals", "Totals", cols, l, cals, c),
    rank: dayRank,
    targets: () => calendars(p, lv, boxOf(sa), boxOf(sb)),
    play() {
      odometer(figA, p.a.totals.contributions, 120);
      odometer(figB, p.b.totals.contributions, 200);
      riseAll([l, c], 160);
    },
  };
}

/** Side by side, day by day: both years as columns on one height scale. One drag turns both. */
function depth(p: Pair, field: Field): CompareScene {
  const e = eyebrow("Day by day");
  const head = headline("Side by side, day by day.");
  const sa = slot(`${handle(p.a)}'s year as columns, one for each day`, "slot-fill slot-depth-half");
  const sb = slot(`${handle(p.b)}'s year as columns, one for each day`, "slot-fill slot-depth-half");
  const pairEl = h(
    "div",
    { class: "depth-pair", attrs: { tabindex: "0", "data-interactive": "1", role: "group", "aria-label": "Both years as columns. Drag or use the arrow keys to turn them." } },
    h("div", { class: "depth-col" }, h("div", { class: "cmp-row" }, tag("a", p.a)), sa),
    h("div", { class: "depth-col" }, h("div", { class: "cmp-row" }, tag("b", p.b)), sb),
  );
  const c = h("p", { class: "caption", text: "Drag to turn both. Touch a column for its day. One height scale." });
  const tip = h("p", { class: "tip", attrs: { role: "status" } });
  const scene: CompareScene = {
    id: "depth",
    label: "Day by day",
    duration: 6500,
    spread: MOTION.spread.default,
    el: section("depth", "Day by day", e, head, pairEl, c, tip),
    rank: dayRank,
    targets: () => columns(p, boxOf(sa), boxOf(sb)),
    play() {
      field.setView(DEFAULT_VIEW);
      riseAll([e, head, c], 0);
    },
  };

  const touched = () => {
    scene.interacted = true;
  };
  const show = (x: number, y: number) => {
    const i = field.pick(x, y);
    const who: Person = i !== null && i >= SLOTS ? "b" : "a";
    const r = who === "a" ? p.a : p.b;
    const day = i === null ? undefined : r.calendar[i % SLOTS];
    const at = i === null ? null : field.anchor(i);
    if (!day || !at) {
      tip.classList.remove("on");
      return;
    }
    tip.textContent = `${handle(r)} · ${WEEKDAYS[day.weekday]!.slice(0, 3)}, ${prettyDate(day.date)} · ${fmt(day.count)}`;
    tip.style.left = `${at.x}px`;
    tip.style.top = `${at.y - 10}px`;
    tip.classList.add("on");
  };

  let drag: { x: number; y: number; moved: boolean } | null = null;
  pairEl.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: false };
    pairEl.setPointerCapture(e.pointerId);
    touched();
  });
  pairEl.addEventListener("pointermove", (e) => {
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
  pairEl.addEventListener("pointerup", release);
  pairEl.addEventListener("pointercancel", release);
  pairEl.addEventListener("pointerleave", () => {
    if (!drag) tip.classList.remove("on");
  });
  pairEl.addEventListener("keydown", (e) => {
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

function rhythm(p: Pair): CompareScene {
  const e = eyebrow("By weekday");
  const head = headline("When you each work.");
  const s = slot("Seven pairs of bars, one pair for each weekday, built from that weekday's days", "slot-fill");
  const best = { a: argmax(p.a.weekdays), b: argmax(p.b.weekdays) };
  const quiet = (r: Recap) => r.totals.contributions === 0;
  const day = (r: Recap, i: number) => (quiet(r) ? "no activity" : `${WEEKDAYS[i]}s`);
  const space = h("div", { class: "axis-space" });
  const marks = marksLayer();
  const c = h(
    "p",
    { class: "caption cmp-key" },
    "Busiest day",
    h("span", { class: "key-item" }, tag("a", p.a), day(p.a, best.a)),
    h("span", { class: "key-item" }, tag("b", p.b), day(p.b, best.b)),
  );
  return {
    id: "rhythm",
    label: "Rhythm",
    duration: 5600,
    spread: MOTION.spread.default,
    el: section("rhythm", "Rhythm", e, head, s, space, c, marks),
    rank: dayRank,
    targets: () => pairedWeekdays(p, boxOf(s)),
    place() {
      const b = boxOf(s);
      marks.replaceChildren();
      WEEKDAYS.forEach((d, i) => mark(marks, d.slice(0, 3), b.x + (b.w / 7) * (i + 0.5), b.y + b.h + 8, { cls: i === best.a || i === best.b ? "strong" : "" }));
    },
    play: () => riseAll([e, head, c], 0),
  };
}

function languages(p: Pair): CompareScene {
  const shared = new Set(sharedLanguages(p));
  const e = eyebrow("Languages");
  const head = headline(languageHeadline(p));
  const sa = slot(`${handle(p.a)}'s days regrouped by language`, "slot-waffle");
  const sb = slot(`${handle(p.b)}'s days regrouped by language`, "slot-waffle");
  const cols = h(
    "div",
    { class: "wf-pair" },
    h("div", { class: "wf-col" }, h("div", { class: "cmp-row" }, tag("a", p.a)), sa),
    h("div", { class: "wf-col" }, h("div", { class: "cmp-row" }, tag("b", p.b)), sb),
  );
  const c = h("p", { class: "caption", text: shared.size ? "Shared languages are in full colour. The rest are lighter." : "Each person's languages are lighter where the other does not use them." });
  return {
    id: "languages",
    label: "Languages",
    duration: 6200,
    spread: MOTION.spread.languages,
    el: section("languages", "Languages", e, head, cols, c),
    rank: dayRank,
    targets: () => waffles(p, boxOf(sa), boxOf(sb), shared),
    play() {
      riseAll([e, head, c], 0);
      rise(cols, 0, 0);
    },
  };
}

function scoreboard(p: Pair): CompareScene {
  const rows = scorecard(p);
  const e = eyebrow("Scorecard");
  const head = headline("The year in six numbers.");
  const list = h("ol", { class: "score" });
  const bars: { a: HTMLElement; b: HTMLElement }[] = [];
  for (const row of rows) {
    const barA = h("div", { class: "row-bar", attrs: { "aria-hidden": "true" } });
    const barB = h("div", { class: "row-bar", attrs: { "aria-hidden": "true" } });
    bars.push({ a: barA, b: barB });
    const who = leader(row);
    const more = who ? h("span", { class: "caption" }, "More: ", tag(who, who === "a" ? p.a : p.b)) : h("span", { class: "caption", text: "Level" });
    const said = h("span", { class: "sr-only", text: `${handle(p.a)} ${fmt(row.a)}, ${handle(p.b)} ${fmt(row.b)}` });
    list.append(h("li", { class: "score-row" }, h("div", { class: "score-head" }, h("span", { class: "score-label", text: row.label }), more), h("div", { class: "score-line" }, barA, barB), said));
  }
  const marks = marksLayer();
  const boxes = () => bars.map((b) => ({ a: boxOf(b.a), b: boxOf(b.b) }));
  return {
    id: "scorecard",
    label: "Scorecard",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("scorecard", "Scorecard", e, head, list, marks),
    rank: dayRank,
    targets: () => scoreBars(boxes(), rows),
    // Each number sits at the end of its own run of cells.
    place() {
      marks.replaceChildren();
      scoreEnds(boxes(), rows).forEach((end, i) => {
        mark(marks, fmt(rows[i]!.a), end.a.x - 8, end.a.y - 8, { anchor: "r", cls: "strong" });
        mark(marks, fmt(rows[i]!.b), end.b.x + 8, end.b.y - 8, { anchor: "l", cls: "strong" });
      });
    },
    play() {
      riseAll([e, head], 0);
      [...list.children].forEach((row, i) => rise(row, 140 + i * 70, 0));
    },
  };
}

/** The last scene: the compare poster, and what to do with it. */
function final(p: Pair, actions: FinalActions): CompareScene {
  const rows = scorecard(p);
  const sa = slot(`${handle(p.a)}'s calendar`, "slot-calendar");
  const sb = slot(`${handle(p.b)}'s calendar`, "slot-calendar");
  const score = h("dl", { class: "cp-score" });
  for (const row of rows) {
    score.append(
      h(
        "div",
        { class: "cp-row" },
        h("dd", { class: "cp-val is-a", text: fmt(row.a) }),
        h("dt", { class: "caption", text: row.label }),
        h("dd", { class: "cp-val is-b", text: fmt(row.b) }),
      ),
    );
  }
  const head = h("header", { class: "poster-head" }, h("span", { class: "wordmark", text: "Orbyn Recap" }), h("span", { class: "mono", text: String(p.a.year) }));
  const names = h(
    "div",
    { class: "cp-names" },
    h("p", { class: "cp-name" }, h("i", { class: "who-dot is-a" }), display(p.a)),
    h("p", { class: "cp-name" }, h("i", { class: "who-dot is-b" }), display(p.b)),
  );
  const poster = h("article", { class: "poster cposter" }, head, names, score, h("div", { class: "cp-cals" }, sa, sb));

  const status = h("p", { class: "status caption", attrs: { role: "status" } });
  const btn = (text: string, cls: string) => h("button", { class: `btn ${cls}`, text, attrs: { type: "button" } });
  const save = btn("Save image", "btn-primary");
  const copy = btn("Copy link", "btn-ghost");
  const swap = btn("Swap", "btn-ghost");
  const quiet = (text: string) => h("button", { class: "link link-quiet", text, attrs: { type: "button" } });
  const others = quiet("Compare others");
  const back = quiet(`Back to ${handle(p.a)}`);
  const bar = h("div", { class: "actions" }, h("div", { class: "actions-main" }, save, copy, swap), h("div", { class: "actions-quiet" }, others, back));

  save.addEventListener("click", async () => {
    status.textContent = "Drawing the poster.";
    try {
      const blob = await renderComparePoster(p);
      const a = h("a", { attrs: { href: URL.createObjectURL(blob), download: `orbyn-recap-${p.a.login}-vs-${p.b.login}-${p.a.year}.png` } });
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
  swap.addEventListener("click", actions.swap);
  others.addEventListener("click", actions.others);
  back.addEventListener("click", actions.back);

  const lv = sharedLevels(p);
  return {
    id: "final",
    label: "Compare poster",
    duration: 0,
    spread: MOTION.spread.default,
    el: h(
      "section",
      { class: "scene scene-c scene-c-final scene-summary", attrs: { "aria-label": "Compare poster" } },
      h("div", { class: "final" }, h("div", { class: "final-theme" }, themeSwitch()), poster, bar, status),
    ),
    rank: dayRank,
    targets: (): Target[] => calendars(p, lv, boxOf(sa), boxOf(sb)),
    play() {
      rise(poster, 0, 0);
      riseAll([...score.children], 160, 50);
      riseAll([...bar.children], 360, 60);
    },
  };
}

/** The scenes in order. */
export function compareScenes(p: Pair, field: Field, actions: FinalActions): (() => CompareScene)[] {
  const flat = [faceoff, totals, (x: Pair) => depth(x, field), rhythm, languages, scoreboard];
  return flat.map((make) => () => make(p)).concat(() => final(p, actions));
}
