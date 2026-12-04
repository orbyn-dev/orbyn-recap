// story/scenes: the scenes of one person's year, one file each; parts.ts holds what they share. What other areas import comes through here.

import type { Recap } from "../../data/api";
import type { Field } from "../../field/field";
import { months, weekdays } from "./bars";
import { hello } from "./hello";
import { languages } from "./languages";
import { persona } from "./persona";
import { repositories } from "./repositories";
import { streak } from "./streak";
import { together } from "./together";
import { total } from "./total";
import type { Scene } from "./parts";

export { fit, fitCalendar, fitCalendarWidth, fmt, halfLabels, mark, marksLayer, plural, shuffledRank, slot, type Scene } from "./parts";

/** The id of each scene `sceneFactories` makes, in order. */
export const SCENE_IDS = ["hello", "total", "weekdays", "months", "streak", "languages", "together", "repositories", "persona"] as const;

export function sceneFactories(r: Recap, field: Field): (() => Scene)[] {
  return [(x: Recap) => hello(x, field), total, weekdays, months, streak, languages, together, repositories, persona].map((make) => () => make(r));
}
