import type { Recap } from "../../data/api";
import { MOTION, riseAll } from "../../ui/anim";
import * as langRows from "../../field/lang-rows";
import { layoutBox } from "../../field/layouts";
import { eyebrow, headline, section, shuffledRank, type Scene } from "./parts";

export function languages(r: Recap): Scene {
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
