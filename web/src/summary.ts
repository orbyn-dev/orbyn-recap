// The last scene: the share studio for one person's year. The field draws the calendar into
// the preview; "Save image" draws the same poster at the format's own size.

import { isSample, type Recap } from "./api";
import { avatarNow, loadAvatar } from "./avatar";
import type { Field, Target } from "./field";
import * as layout from "./layouts";
import type { Scene } from "./scenes";
import { calendarTones } from "./poster/draw";
import { shareText } from "./poster/data";
import { TEMPLATES, type Format } from "./poster/spec";
import { studio, type Studio } from "./studio";
import { h } from "./anim";

export interface FinalActions {
  /** "Watch again" in the story, "Watch the story" on the card page. */
  replay: { label: string; run(): void };
  restart(): void;
  /** Goes to the comparison with another person. Not offered for the sample. */
  compare?(login: string): void;
}

export interface FinalView {
  el: HTMLElement;
  targets(): Target[];
  play(): void;
}

export interface FinalOptions {
  /** Where the studio starts, from the card page's address. */
  start?: { template?: string; format?: string };
  /** Called when the field's targets change, so it can fly there. */
  onLayout(): void;
  /** Clears the field at once after the hand-over to the slot. */
  release?(): void;
  /** Called when the person picks another template or format. */
  onChoice?(template: string, format: Format): void;
}

/** The studio for a single year. The story's last scene and the card page are both this. */
export function finalView(r: Recap, actions: FinalActions, opts: FinalOptions): FinalView {
  const base = isSample(r) ? "/sample" : `/${encodeURIComponent(r.login)}`;
  const s: Studio = studio({
    templates: TEMPLATES,
    start: { template: opts.start?.template ?? "", format: opts.start?.format ?? "" },
    storeKey: "orbyn-recap-studio",
    job: (template, format) => ({ kind: "single", r, img: avatarNow(r) ?? null, template: template as never, format }),
    ready: loadAvatar(r),
    field: (rect) => layout.calendar(r, rect, { tone: calendarTones(r) }),
    onLayout: opts.onLayout,
    release: opts.release,
    onChoice: opts.onChoice,
    text: shareText(r),
    url: (template, format) => `${location.origin}${base}/card?year=${r.year}&t=${template}&f=${format.id}`,
    file: (template, format) => `orbyn-recap-${r.login}-${r.year}-${template}-${format.id}.png`,
    links: [
      { label: actions.replay.label, run: actions.replay.run },
      { label: "Try another name", run: actions.restart },
    ],
    compare: isSample(r) ? undefined : actions.compare,
  });
  return { el: h("div", { class: "final" }, s.el), targets: s.targets, play: s.play };
}

export function summaryScene(r: Recap, actions: FinalActions, field: Field): Scene {
  const view = finalView(r, actions, { onLayout: () => field.to(view.targets(), { spread: 520 }), release: () => field.release() });
  return {
    id: "summary",
    label: "Summary",
    duration: 0,
    spread: 520,
    el: h("section", { class: "scene scene-summary", attrs: { "aria-label": "Summary" } }, view.el),
    targets: () => view.targets(),
    play: view.play,
  };
}
