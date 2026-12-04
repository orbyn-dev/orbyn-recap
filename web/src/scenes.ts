// The story's nine scenes before the summary. Each builds its text and the empty
// slot the field will fill; `targets` reads the slot's rectangle and says where
// every day goes; `play` starts the text.

import type { Recap } from "./api";
import { MONTHS, MONTHS_LONG, MOTION, WEEKDAYS, countUp, h, odometer, prettyDate, rise, riseAll } from "./anim";
import type { Target } from "./field";
import * as layout from "./layouts";
import { boxOf } from "./layouts";

export interface Scene {
  id: string;
  /** Accessible name for the progress segment. */
  label: string;
  /** Milliseconds before auto-advance; 0 waits for input. */
  duration: number;
  /** Wave spread for the cells, in ms. */
  spread: number;
  el: HTMLElement;
  /** Where each day goes, from the slots' current rectangles. */
  targets(): Target[];
  play(): void;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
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
const lede = (text: string) => h("p", { class: "lede", text });
const caption = (text: string) => h("p", { class: "caption", text });

/** A row of mono labels that share the bar columns' width, so each sits under its bar. */
function axis(labels: string[], best: number): HTMLElement {
  const el = h("div", { class: "axis", attrs: { "aria-hidden": "true" } });
  el.style.gridTemplateColumns = `repeat(${labels.length}, 1fr)`;
  labels.forEach((text, i) => el.append(h("span", { class: i === best ? "is-best" : "", text })));
  return el;
}

const empty = (r: Recap) => r.totals.contributions === 0;

function hello(r: Recap): Scene {
  const e = eyebrow("Orbyn Recap");
  const title = h("h1", { class: "display", text: r.name ?? `@${r.login}` });
  const l = lede(`@${r.login} · ${r.year} on GitHub`);
  const c = caption("Every mark below is one day of your year.");
  const s = slot("One bar for each day of the year, taller on busier days", "slot-wave");
  return {
    id: "hello",
    label: "Hello",
    duration: 5600,
    spread: MOTION.spread.hello,
    el: section("hello", "Hello", e, title, l, c, s),
    targets: () => layout.waveform(r, boxOf(s)),
    play() {
      rise(e, 0);
      rise(title, 90, MOTION.text.titleRise);
      riseAll([l, c], 200);
    },
  };
}

function total(r: Recap): Scene {
  const fig = h("p", { class: "figure" });
  const l = lede(`contributions in ${r.year}`);
  const s = slot(`Calendar of ${r.year}, one square for each day`, "slot-calendar");
  const c = caption(`${plural(r.active_days, "active day")} · ${plural(r.totals.commits, "commit")}`);
  return {
    id: "total",
    label: "Total",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("total", "Total", fig, l, s, c),
    targets: () => layout.calendar(r, boxOf(s)),
    play() {
      odometer(fig, r.totals.contributions, 120);
      riseAll([l, c], 160);
    },
  };
}

function weekdays(r: Recap): Scene {
  const best = layout.argmax(r.weekdays);
  const e = eyebrow("By weekday");
  const head = headline(empty(r) ? "Nothing to chart this year." : `${WEEKDAYS[best]}s were your busiest day.`);
  const s = slot("Seven bars, one for each weekday, built from that weekday's days", "slot-bars");
  const ax = axis(WEEKDAYS.map((d) => d.slice(0, 3)), best);
  return {
    id: "weekdays",
    label: "By weekday",
    duration: 5600,
    spread: MOTION.spread.default,
    el: section("weekdays", "By weekday", e, head, s, ax),
    targets: () => layout.weekdays(r, boxOf(s)),
    play: () => riseAll([e, head, ax], 0),
  };
}

function months(r: Recap): Scene {
  const best = layout.argmax(r.months);
  const e = eyebrow("By month");
  const head = headline(empty(r) ? "Nothing to chart this year." : `${MONTHS_LONG[best]} was your busiest month.`);
  const s = slot("Twelve bars, one for each month, built from that month's days", "slot-bars");
  const ax = axis(MONTHS.map((m) => m.charAt(0)), best);
  return {
    id: "months",
    label: "By month",
    duration: 5600,
    spread: MOTION.spread.default,
    el: section("months", "By month", e, head, s, ax),
    targets: () => layout.months(r, boxOf(s)),
    play: () => riseAll([e, head, ax], 0),
  };
}

function streak(r: Recap): Scene {
  const { days, start, end } = r.longest_streak;
  const e = eyebrow("Longest streak");
  const fig = h("p", { class: "figure" });
  const dates = start && end && days > 0 ? `${prettyDate(start)} to ${prettyDate(end)}` : "";
  const l = lede(days > 0 ? `${days === 1 ? "day" : "days"} in a row, ${dates}` : "No streak this year.");
  const s = slot("The calendar with the longest streak and the busiest day lit", "slot-calendar");
  const key = h("p", { class: "key caption" });
  if (days > 0) key.append(h("span", { class: "key-item" }, h("i", { class: "swatch swatch-ink" }), "Streak"));
  if (r.busiest_day) {
    const busy = `Busiest day, ${prettyDate(r.busiest_day.date)}, ${plural(r.busiest_day.count, "contribution")}`;
    key.append(h("span", { class: "key-item" }, h("i", { class: "swatch swatch-hl" }), busy));
  }
  return {
    id: "streak",
    label: "Longest streak",
    duration: 6000,
    spread: MOTION.spread.default,
    el: section("streak", "Longest streak", e, fig, l, s, key),
    targets: () => layout.streak(r, boxOf(s)),
    play() {
      rise(e, 0);
      odometer(fig, days, 80);
      riseAll([l, key], 140);
    },
  };
}

function languages(r: Recap): Scene {
  const top = r.languages[0];
  const e = eyebrow("Languages");
  const head = headline(top ? `Mostly ${top.name}.` : "No language data this year.");
  const s = slot("Days regrouped into blocks, one block of colour for each language", "slot-waffle");
  const legend = h("ul", { class: "legend" });
  for (const lang of r.languages) {
    const sw = h("i", { class: "swatch" });
    sw.style.background = lang.color; // a language colour from GitHub is data, not theme
    legend.append(h("li", {}, sw, h("span", { class: "legend-name", text: lang.name }), h("span", { class: "mono", text: shareLabel(lang.share) })));
  }
  return {
    id: "languages",
    label: "Languages",
    duration: 6200,
    spread: MOTION.spread.languages,
    el: section("languages", "Languages", e, head, s, legend),
    targets: () => layout.waffle(r, boxOf(s)),
    play() {
      riseAll([e, head], 0);
      riseAll([...legend.children], 160, 60);
    },
  };
}

function together(r: Recap): Scene {
  const e = eyebrow("With others");
  const head = headline("The work you shared.");
  const stats = h("dl", { class: "stats" });
  const nums: [HTMLElement, number][] = [];
  for (const [label, value] of [
    ["Pull requests", r.totals.pull_requests],
    ["Reviews", r.totals.reviews],
    ["Issues", r.totals.issues],
  ] as const) {
    const dd = h("dd", { class: "stat-num" });
    nums.push([dd, value]);
    stats.append(h("div", {}, h("dt", { class: "caption", text: label }), dd));
  }
  const s = slot("The year as a quiet waveform", "slot-strip");
  const c = caption(`${plural(r.totals.stars_given, "star")} given · ${plural(r.totals.repositories, "repository", "repositories")} · ${plural(r.totals.followers, "follower")}`);
  return {
    id: "together",
    label: "With others",
    duration: 5600,
    spread: MOTION.spread.default,
    el: section("together", "With others", e, head, stats, s, c),
    targets: () => layout.waveform(r, boxOf(s), 0.45),
    play() {
      riseAll([e, head, ...stats.children], 0, 100);
      nums.forEach(([el, v], i) => countUp(el, v, 200 + i * 100));
      riseAll([c], 480);
    },
  };
}

function repositories(r: Recap): Scene {
  const e = eyebrow("Repositories");
  const head = headline(r.top_repos.length ? "Where your commits went." : "No repository commits this year.");
  const list = h("ol", { class: "repos" });
  const bars: HTMLElement[] = [];
  const counts: [HTMLElement, number][] = [];
  for (const repo of r.top_repos) {
    const bar = h("div", { class: "repo-bar", attrs: { "aria-hidden": "true" } });
    const count = h("span", { class: "repo-count mono" });
    bars.push(bar);
    counts.push([count, repo.commits]);
    const meta = repo.private ? "Private repository" : [repo.language ?? "No language", plural(repo.stars, "star")].join(" · ");
    list.append(
      h(
        "li",
        { class: "repo" },
        h("div", { class: "repo-id" }, h("span", { class: "repo-name", text: repo.private ? "Private repository" : repo.name }), h("span", { class: "caption", text: meta })),
        bar,
        count,
      ),
    );
  }
  return {
    id: "repositories",
    label: "Repositories",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("repositories", "Repositories", e, head, list),
    targets: () => layout.repoBars(r, bars.map(boxOf)),
    play() {
      riseAll([e, head], 0);
      riseAll([...list.children], 140, 70);
      counts.forEach(([el, v], i) => countUp(el, v, 200 + i * 70));
    },
  };
}

function persona(r: Recap): Scene {
  const e = eyebrow(`${r.year} in one word`);
  const title = h("h2", { class: "display", text: r.persona.title });
  const l = lede(r.persona.line);
  const s = slot("The year as a ring, January at the top, busier days standing taller", "slot-ring");
  const centre = h("div", { class: "persona-text" }, e, title, l);
  return {
    id: "persona",
    label: "Persona",
    duration: 7000,
    spread: MOTION.spread.persona,
    el: section("persona", "Persona", s, centre),
    targets: () => layout.ring(r, boxOf(s)),
    play() {
      rise(e, 200);
      rise(title, 300, MOTION.text.titleRise);
      rise(l, 420);
    },
  };
}

export function sceneFactories(r: Recap): (() => Scene)[] {
  return [hello, total, weekdays, months, streak, languages, together, repositories, persona].map((make) => () => make(r));
}
