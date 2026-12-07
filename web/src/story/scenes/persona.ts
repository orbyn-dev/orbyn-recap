import type { Recap } from "../../data/api";
import { MOTION, fmt, h, prettyDate, rise } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { caption, eyebrow, mark, marksLayer, section, slot, type Scene } from "./parts";

export function persona(r: Recap): Scene {
  const e = eyebrow(`${r.year} in one word`);
  const title = h("h2", { class: "display", text: r.persona.title });
  const line = h("p", { class: "persona-line", text: r.persona.line });
  const ach = r.achievements?.length
    ? h(
        "ul",
        { class: "persona-achievements", attrs: { "aria-label": "GitHub achievements" } },
        ...r.achievements.map((a) =>
          h(
            "li",
            {},
            h("span", { class: "ach-name", text: a.name }),
            ...(a.tier > 1 ? [h("span", { class: "ach-tier mono", text: `×${a.tier}` })] : []),
          ),
        ),
      )
    : null;
  const s = slot("Every day of the year sorted from busiest to quietest in one square grid, the busiest day lit", "slot-sorted clear");
  const c = caption(`Your ${r.calendar.length} days, busiest first.`);
  const words = h("div", { class: "persona-words" }, e, title, line, ...(ach ? [ach] : []));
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
      if (ach) rise(ach, 480);
      rise(c, 520);
    },
  };
}
