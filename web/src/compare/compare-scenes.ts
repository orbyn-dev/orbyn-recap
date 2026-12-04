// The comparison's scenes. Same contract as the story's: each builds its text and the
// slots the field will fill, `targets` reads the slots' rectangles, `play` starts the text.
// Person A is ink and person B is the highlight in every scene; each name sits next to its colour.

import type { Recap } from "../data/api";
import { MOTION, WEEKDAYS, MONTHS, prettyDate, h, odometer, rise, riseAll } from "../ui/anim";
import { attachDepthControls } from "../field/depth-controls";
import { avatarEl, avatarNow, loadAvatar } from "../ui/avatar";
import * as langRows from "../field/lang-rows";
import { DEFAULT_VIEW, type Field } from "../field/field";
import { argmax, boxOf, layoutBox } from "../field/layouts";
import * as layout from "../field/layouts";
import { fit, halfLabels, mark, marksLayer, shuffledRank, slot, type Scene } from "../story/scenes";
import {
  compareHref,
  display,
  fmt,
  handle,
  languageHeadline,
  leader,
  scorecard,
  sharedLevels,
  type Pair,
  type Person,
  type ScoreRow,
} from "../data/compare-data";
import { SLOTS, calendars, columns, monthFit, monthGridPair, pair, pairedWeekdays, scoreBars, scoreEnds } from "../field/compare-layouts";
import { COMPARE_TEMPLATES } from "../share/poster/spec";
import { studio } from "../share/studio";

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
  const sa = slot(`${handle(p.a)}'s year as twelve month grids, one square for each day`, "slot-fit clear");
  const sb = slot(`${handle(p.b)}'s year as twelve month grids, one square for each day`, "slot-fit clear");
  const sets = h(
    "div",
    { class: "set-pair" },
    h("div", { class: "set-col" }, h("div", { class: "cmp-row cmp-head" }, avatarEl(p.a, 64), tag("a", p.a)), sa),
    h("div", { class: "set-col" }, h("div", { class: "cmp-row cmp-head" }, avatarEl(p.b, 64), tag("b", p.b)), sb),
  );
  const c = h("p", { class: "caption", text: "Every square is one day, shaded on one scale." });
  const marks = marksLayer();
  const lv = sharedLevels(p);
  // Both people's grids take one size: the smaller room's natural size.
  const fitBoth = () => {
    fit(sa, (room) => monthFit(room), sets);
    fit(sb, (room) => monthFit(room), sets);
    const w = Math.min(sa.offsetWidth, sb.offsetWidth);
    const h = Math.min(sa.offsetHeight, sb.offsetHeight);
    for (const s of [sa, sb]) {
      s.style.width = `${w}px`;
      s.style.height = `${h}px`;
    }
  };
  return {
    id: "faceoff",
    label: "Face-off",
    duration: 5600,
    spread: MOTION.spread.hello,
    el: section("faceoff", "Face-off", names, l, sets, c, marks),
    rank: dayRank,
    targets: () => {
      fitBoth();
      return monthGridPair(p, lv, boxOf(sa), boxOf(sb)).targets;
    },
    place() {
      const g = monthGridPair(p, lv, boxOf(sa), boxOf(sb));
      marks.replaceChildren();
      if (g.labels) for (const blocks of [g.a, g.b]) blocks.forEach((b, m) => mark(marks, MONTHS[m]!, b.x, b.y + 2, { anchor: "l" }));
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
  const sa = slot(`${handle(p.a)}'s calendar, one square for each day`, "slot-fit clear");
  const sb = slot(`${handle(p.b)}'s calendar, one square for each day`, "slot-fit clear");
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
    targets: () => {
      // Both calendars share the room the figures and the caption leave, at one size (two half-years each on phones).
      const halves = layout.onPhone();
      cals.classList.add("fit-measure");
      for (const s of [sa, sb]) {
        s.classList.add("slot-measure");
        s.style.width = s.style.height = "";
      }
      const room = { w: Math.min(sa.offsetWidth, sb.offsetWidth), h: Math.min(sa.offsetHeight, sb.offsetHeight) };
      cals.classList.remove("fit-measure");
      const n = layout.calendarSize(p.a, room, halves);
      for (const s of [sa, sb]) {
        s.classList.remove("slot-measure");
        s.style.width = `${Math.round(n.w)}px`;
        s.style.height = `${Math.round(n.h)}px`;
      }
      halfLabels(sa, p.a, halves);
      halfLabels(sb, p.b, halves);
      return calendars(p, lv, boxOf(sa), boxOf(sb), halves);
    },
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

  attachDepthControls({
    target: pairEl,
    field,
    scene,
    tip,
    text: (i) => {
      const r = i >= SLOTS ? p.b : p.a;
      const day = r.calendar[i % SLOTS];
      return day ? `${handle(r)} · ${WEEKDAYS[day.weekday]!.slice(0, 3)}, ${prettyDate(day.date)} · ${fmt(day.count)}` : null;
    },
  });
  return scene;
}

function rhythm(p: Pair): CompareScene {
  const e = eyebrow("By weekday");
  const head = headline("When you each work.");
  const s = slot("Seven pairs of bars, one pair for each weekday, built from that weekday's days", "slot-fit");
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
    targets: () => {
      fit(s, (room) => ({ w: room.w, h: Math.min(room.h, Math.max(220, room.w * 0.32)) }));
      return pairedWeekdays(p, boxOf(s));
    },
    place() {
      const b = boxOf(s);
      marks.replaceChildren();
      WEEKDAYS.forEach((d, i) => mark(marks, d.slice(0, 3), b.x + (b.w / 7) * (i + 0.5), b.y + b.h + 8, { cls: i === best.a || i === best.b ? "strong" : "" }));
    },
    play: () => riseAll([e, head, c], 0),
  };
}

function languages(p: Pair): CompareScene {
  const rows = langRows.pairRows(p.a, p.b);
  const e = eyebrow("Languages");
  const head = headline(languageHeadline(p));
  // One cell size for both people: one cell is five percent everywhere.
  const most = Math.max(1, ...[...rows.a, ...rows.b].map((r) => langRows.cellsFor(r.share)));
  const va = langRows.rowsEl(rows.a, { login: handle(p.a), most });
  const vb = langRows.rowsEl(rows.b, { login: handle(p.b), most });
  // The person colours mean nothing in this scene (cells are language colours), so the header is the avatar and the login.
  const col = (r: Recap, view: langRows.RowsView) => h("div", { class: "wf-col" }, h("div", { class: "cmp-row cmp-head" }, avatarEl(r, 28), h("span", { class: "who who-plain", text: handle(r) })), view.el);
  const cols = h("div", { class: "wf-pair" }, col(p.a, va), col(p.b, vb));
  return {
    id: "languages",
    label: "Languages",
    duration: 6200,
    spread: MOTION.spread.languages,
    el: section("languages", "Languages", e, head, cols),
    rank: shuffledRank(SLOTS, p.a.year),
    targets: () => pair(langRows.langRuns(rows.a, va.tracks.map(layoutBox), SLOTS, { most }), langRows.langRuns(rows.b, vb.tracks.map(layoutBox), SLOTS, { most })),
    play() {
      riseAll([e, head], 0);
      riseAll([...va.el.children], 140, 70);
      riseAll([...vb.el.children], 140, 70);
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

/** The last scene: the share studio, with the two comparison templates. */
function final(p: Pair, actions: FinalActions): CompareScene {
  const base = `${location.origin}${compareHref(p.a.login, p.b.login, p.a.year)}`;
  const s = studio({
    templates: COMPARE_TEMPLATES,
    start: { template: "", format: "" },
    storeKey: "orbyn-recap-studio-compare",
    job: (template, format) => ({ kind: "pair", p, imgs: [avatarNow(p.a) ?? null, avatarNow(p.b) ?? null], template: template as never, format }),
    ready: Promise.all([loadAvatar(p.a), loadAvatar(p.b)]),
    onLayout: () => {},
    text: `${handle(p.a)} and ${handle(p.b)}, ${p.a.year} on GitHub: ${fmt(p.a.totals.contributions)} and ${fmt(p.b.totals.contributions)} contributions.`,
    url: () => base,
    file: (template, format) => `orbyn-recap-${p.a.login}-vs-${p.b.login}-${p.a.year}-${template}-${format.id}.png`,
    links: [
      { label: "Swap", run: actions.swap },
      { label: "Compare others", run: actions.others },
      { label: `Back to ${handle(p.a)}`, run: actions.back },
    ],
  });
  return {
    id: "final",
    label: "Compare poster",
    duration: 0,
    spread: MOTION.spread.default,
    el: h("section", { class: "scene scene-c scene-c-final scene-summary", attrs: { "aria-label": "Compare poster" } }, h("div", { class: "final" }, s.el)),
    rank: dayRank,
    targets: () => [],
    play: s.play,
  };
}

/** The scenes in order. */
export function compareScenes(p: Pair, field: Field, actions: FinalActions): (() => CompareScene)[] {
  const flat = [faceoff, totals, (x: Pair) => depth(x, field), rhythm, languages, scoreboard];
  return flat.map((make) => () => make(p)).concat(() => final(p, actions));
}
