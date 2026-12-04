import type { Recap } from "../../data/api";
import { MOTION, fmt, h, odometer, prettyDate, reduced, rise } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf, calendarGeom } from "../../field/layouts";
import { AXIS_GAP, eyebrow, fitCalendar, mark, marksLayer, section, slot, type Scene } from "./parts";

function leader(layer: HTMLElement, x: number, yFrom: number, yTo: number) {
  const el = h("i", { class: "leader" });
  el.style.left = `${x}px`;
  el.style.top = `${Math.min(yFrom, yTo)}px`;
  el.style.height = `${Math.abs(yTo - yFrom)}px`;
  layer.append(el);
}

export function streak(r: Recap): Scene {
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
