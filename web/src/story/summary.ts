// The last scene: the share studio for one person's year. The field draws the calendar into
// the preview; "Save image" draws the same poster at the format's own size.

import type { Recap } from "../data/api";
import { avatarNow, loadAvatar } from "../ui/avatar";
import type { Field, Target } from "../field/field";
import * as layout from "../field/layouts";
import type { Scene } from "./scenes";
import { calendarTones } from "../share/poster/draw";
import { shareText } from "../share/poster/data";
import { TEMPLATES, type Format } from "../share/poster/spec";
import { studio, type Studio } from "../share/studio";
import { h } from "../ui/anim";
import { offerSurvey } from "../data/analytics";
import { surveyRow } from "./survey";

export interface FinalActions {
  /** "Watch again" in the story, "Watch the story" on the card page. */
  replay: { label: string; run(): void };
  restart(): void;
  /** Goes to the comparison with another person. */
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
  /** Added to the share text (the game's score). */
  shareSuffix?: string;
  /** Offers the "How was your recap?" row under the links, when PostHog has the survey active. */
  survey?: boolean;
}

/** The studio for a single year. The story's last scene and the card page are both this. */
export function finalView(r: Recap, actions: FinalActions, opts: FinalOptions): FinalView {
  const base = `/${encodeURIComponent(r.login)}`;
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
    text: shareText(r) + (opts.shareSuffix ?? ""),
    url: (template, format) => `${location.origin}${base}/card?year=${r.year}&t=${template}&f=${format.id}`,
    file: (template, format) => `orbyn-recap-${r.login}-${r.year}-${template}-${format.id}.png`,
    links: [
      { label: actions.replay.label, run: actions.replay.run },
      { label: "Try another name", run: actions.restart },
    ],
    compare: actions.compare,
  });
  if (opts.survey) offerSurvey((offer) => s.el.isConnected && s.addToPanel(surveyRow(offer)));
  return { el: h("div", { class: "final" }, s.el), targets: s.targets, play: s.play };
}

export function summaryScene(r: Recap, actions: FinalActions, field: Field, game?: { score?: HTMLElement; shareSuffix?: string; survey?: boolean }): Scene {
  const view = finalView(r, actions, { onLayout: () => field.to(view.targets(), { spread: 520 }), release: () => field.release(), shareSuffix: game?.shareSuffix, survey: game?.survey });
  return {
    id: "summary",
    label: "Summary",
    duration: 0,
    spread: 520,
    el: h("section", { class: "scene scene-summary", attrs: { "aria-label": "Summary" } }, ...(game?.score ? [game.score] : []), view.el),
    targets: () => view.targets(),
    play: view.play,
  };
}
