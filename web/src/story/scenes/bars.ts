import type { Recap } from "../../data/api";
import { MONTHS, MONTHS_LONG, MOTION, WEEKDAYS, fmt, h, rise, riseAll } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { AXIS_GAP, empty, eyebrow, fit, headline, mark, marksLayer, section, slot, type Scene } from "./parts";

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

export const weekdays = (r: Recap) =>
  bars(r, "weekdays", "By weekday", "By weekday", `${WEEKDAYS[layout.argmax(r.weekdays)]}s were your busiest day.`, layout.weekdayStack, WEEKDAYS.map((d) => d.slice(0, 3)), layout.argmax(r.weekdays));

export const months = (r: Recap) =>
  bars(r, "months", "By month", "By month", `${MONTHS_LONG[layout.argmax(r.months)]} was your busiest month.`, layout.monthStack, MONTHS.map((m) => m.charAt(0)), layout.argmax(r.months));
