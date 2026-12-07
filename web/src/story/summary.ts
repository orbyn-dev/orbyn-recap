// The last scene: the share studio for one person's year. The field draws the calendar into
// the preview; "Save image" draws the same poster at the format's own size.

import type { Recap } from "../data/api";
import { avatarNow, loadAvatar } from "../ui/avatar";
import type { Field, Target } from "../field/field";
import * as layout from "../field/layouts";
import type { Scene } from "./scenes";
import { calendarTones } from "../share/poster/draw";
import { MAX_STATS, availableStats, defaultStats, parseStats, shareText, statName, type StatId } from "../share/poster/data";
import { track } from "../data/analytics";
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
  start?: { template?: string; format?: string; stats?: string; badges?: string; achievements?: string };
  /** Called when the field's targets change, so it can fly there. */
  onLayout(): void;
  /** Clears the field at once after the hand-over to the slot. */
  release?(): void;
  /** Called when the person picks another template or format, or changes what the poster shows. */
  onChoice?(template: string, format: Format, poster: { stats?: string; badges?: string; achievements?: string }): void;
  /** Added to the share text (the game's score). */
  shareSuffix?: string;
  /** Offers the "How was your recap?" row under the links, when PostHog has the survey active. */
  survey?: boolean;
}

/** The studio for a single year. The story's last scene and the card page are both this. */
export function finalView(r: Recap, actions: FinalActions, opts: FinalOptions): FinalView {
  const base = `/${encodeURIComponent(r.login)}`;
  // What the poster shows: the picked stats, badges, and achievements. The address carries them only when changed.
  const defaults = defaultStats(r);
  const hasAch = Boolean(r.achievements?.length);
  let picks: StatId[] = parseStats(r, opts.start?.stats) ?? defaults;
  let badges = opts.start?.badges !== "0";
  let achievements = opts.start?.achievements !== "0";
  const posterQuery = () => ({
    stats: picks.join(",") === defaults.join(",") ? undefined : picks.join(","),
    badges: badges ? undefined : "0",
    achievements: hasAch && !achievements ? "0" : undefined,
  });
  const extra = () => {
    const q = posterQuery();
    return (q.stats ? `&s=${q.stats}` : "") + (q.badges ? "&b=0" : "") + (q.achievements ? "&a=0" : "");
  };
  const picker = posterPicker(r, () => picks, () => badges, () => achievements, (next, on, achOn) => {
    picks = next;
    badges = on;
    achievements = achOn;
    s.refresh();
  });
  const s: Studio = studio({
    templates: TEMPLATES,
    start: { template: opts.start?.template ?? "", format: opts.start?.format ?? "" },
    storeKey: "orbyn-recap-studio",
    job: (template, format) => ({ kind: "single", r, img: avatarNow(r) ?? null, template: template as never, format, stats: picks, badges, achievements }),
    options: { title: "On the poster", el: picker },
    ready: loadAvatar(r),
    field: (rect) => layout.calendar(r, rect, { tone: calendarTones(r) }),
    onLayout: opts.onLayout,
    release: opts.release,
    onChoice: (template, format) => opts.onChoice?.(template, format, posterQuery()),
    text: shareText(r) + (opts.shareSuffix ?? ""),
    url: (template, format) => `${location.origin}${base}/card?year=${r.year}&t=${template}&f=${format.id}${extra()}`,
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

/** Chips for each stat the year can show (up to six on), one for badges, and one for achievements when present. */
function posterPicker(
  r: Recap,
  picks: () => StatId[],
  badges: () => boolean,
  achievements: () => boolean,
  change: (picks: StatId[], badges: boolean, achievements: boolean) => void,
): HTMLElement {
  const all = availableStats(r);
  const hint = h("p", { class: "caption picker-hint", text: `Pick up to ${MAX_STATS} stats.`, attrs: { role: "status" } });
  const chips = h("div", { class: "chips", attrs: { role: "group", "aria-label": "Stats on the poster" } });
  const statChips = all.map((id) => {
    const chip = h("button", { class: "chip", text: statName(r, id), attrs: { type: "button", "aria-pressed": "false" } });
    chip.addEventListener("click", () => {
      const now = picks();
      const on = now.includes(id);
      if (!on && now.length >= MAX_STATS) {
        hint.textContent = `Maximum ${MAX_STATS} stats selected.`;
        return;
      }
      if (on && now.length === 1) {
        hint.textContent = "Keep at least one.";
        return;
      }
      const next = on ? now.filter((x) => x !== id) : all.filter((x) => x === id || now.includes(x));
      hint.textContent = `Pick up to ${MAX_STATS} stats.`;
      track("poster_stats_changed", { stat: id, on: !on, count: next.length });
      change(next, badges(), achievements());
      sync();
    });
    chips.append(chip);
    return chip;
  });
  const badgeChip = h("button", { class: "chip chip-badges", text: "Badges", attrs: { type: "button", "aria-pressed": "false" } });
  badgeChip.addEventListener("click", () => {
    track("poster_badges_toggled", { on: !badges() });
    change(picks(), !badges(), achievements());
    sync();
  });
  chips.append(badgeChip);
  const achChip = r.achievements?.length
    ? h("button", { class: "chip chip-achievements", text: "Achievements", attrs: { type: "button", "aria-pressed": "false" } })
    : null;
  if (achChip) {
    achChip.addEventListener("click", () => {
      track("poster_achievements_toggled", { on: !achievements() });
      change(picks(), badges(), !achievements());
      sync();
    });
    chips.append(achChip);
  }
  const sync = () => {
    statChips.forEach((chip, i) => chip.setAttribute("aria-pressed", String(picks().includes(all[i]!))));
    badgeChip.setAttribute("aria-pressed", String(badges()));
    achChip?.setAttribute("aria-pressed", String(achievements()));
  };
  sync();
  return h("div", { class: "picker" }, chips, hint);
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
