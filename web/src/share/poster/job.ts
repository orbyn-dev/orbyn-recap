// What a drawing is made from: the data, the avatar pictures, the template and the format.

import type { Recap } from "../../data/api";
import type { Pair } from "../../data/compare-data";
import type { StatId } from "./data";
import type { CompareTemplateId, Format, TemplateId } from "./spec";

export interface SingleJob {
  kind: "single";
  r: Recap;
  img: HTMLImageElement | null;
  template: TemplateId;
  format: Format;
  /** The stats the person picked, in order. Absent: the defaults. */
  stats?: StatId[];
  /** Whether the milestone badges show. Absent: they do. */
  badges?: boolean;
  /** Whether the GitHub achievements show. Absent: they do. */
  achievements?: boolean;
  /** On screen the field draws the calendar over the preview; the canvas leaves it out. */
  fieldCalendar?: boolean;
}

export interface PairJob {
  kind: "pair";
  p: Pair;
  imgs: [HTMLImageElement | null, HTMLImageElement | null];
  template: CompareTemplateId;
  format: Format;
}

export type Job = SingleJob | PairJob;
