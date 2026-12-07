import type { Recap } from "../../data/api";
import { MOTION, countUp, fmt, h, rise, riseAll } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { caption, eyebrow, section, slot, type Scene } from "./parts";

export function together(r: Recap): Scene {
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
      c.textContent = counts.every((n) => n === 0)
        ? "No shared activity this year."
        : `Each square is ${unit === 1 ? "one" : fmt(unit)} pull ${unit === 1 ? "request" : "requests"}, ${unit === 1 ? "review or issue" : "reviews or issues"}.`;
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
