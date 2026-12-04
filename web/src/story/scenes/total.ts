import type { Recap } from "../../data/api";
import { MOTION, odometer, plural, h, rise } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { caption, fitCalendar, section, slot, type Scene } from "./parts";

export function total(r: Recap): Scene {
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
