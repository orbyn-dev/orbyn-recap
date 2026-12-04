// What the scenes share: the Scene type, the slot the canvas reads, fitting a slot to its room, the labels over the field and the text helpers.

import type { Recap } from "../../data/api";
import { fmt, h, plural } from "../../ui/anim";
import type { Target } from "../../field/field";
import { calendarGeom } from "../../field/layouts";
import * as layout from "../../field/layouts";

export interface Scene {
  id: string;
  /** Accessible name for the progress segment. */
  label: string;
  /** Milliseconds before auto-advance; 0 waits for input. */
  duration: number;
  /** Wave spread for the cells, in ms. */
  spread: number;
  /** Wave order of each cell, 0 to 1; defaults to day order. */
  rank?: (i: number) => number;
  el: HTMLElement;
  /** Where each day goes, from the slots' current rectangles. */
  targets(): Target[];
  /** Puts labels at cell coordinates; called after every layout change. */
  place?(): void;
  play(): void;
  /** Set once the person touches an interactive field: auto-advance stops. */
  interacted?: boolean;
  /** A card the story waits on: no taps, arrow keys or progress move it on (Escape still leaves). */
  hold?: boolean;
}

export { fmt, plural };

/** A repeatable shuffle of 0..n-1 as ranks 0..1, so the same year always regroups the same way. */
export function shuffledRank(n: number, seed: number): (i: number) => number {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const pos = new Array<number>(n);
  order.forEach((cell, k) => (pos[cell] = k));
  return (i) => (pos[i] ?? 0) / Math.max(1, n - 1);
}

export function section(id: string, label: string, ...children: Node[]): HTMLElement {
  return h("section", { class: `scene scene-${id}`, attrs: { "aria-label": label } }, ...children);
}

/** The element the canvas reads its rectangle from. Text never sits inside it. */
export function slot(description: string, cls = ""): HTMLDivElement {
  // A calendar or another dense grid of day cells: the ambient grid keeps out of it.
  const clear = /\bclear\b/.test(cls);
  return h("div", { class: `slot ${cls}`.trim(), attrs: { role: "img", "aria-label": description, ...(clear ? { "data-clear": "" } : {}) } });
}

/**
 * Fit, not fill: the slot takes the room the words leave, then shrinks to the size its field draws at,
 * so the words and the field centre together as one block. Called before the slot is read.
 */
export function fit(s: HTMLElement, natural: (room: { w: number; h: number }) => { w: number; h: number }, host?: HTMLElement): void {
  // `host` is a wrapper that grows to the room while measuring and sits at its content's size after.
  host?.classList.add("fit-measure");
  s.classList.add("slot-measure");
  s.style.width = "";
  s.style.height = "";
  const room = { w: s.offsetWidth, h: s.offsetHeight };
  s.classList.remove("slot-measure");
  host?.classList.remove("fit-measure");
  const n = natural(room);
  s.style.width = `${Math.round(n.w)}px`;
  s.style.height = `${Math.round(n.h)}px`;
}

/** The two half-year labels live inside the calendar's slot, at its cell rows, so the clear area covers them. */
export function halfLabels(s: HTMLElement, y: layout.Year, halves: boolean) {
  s.querySelectorAll(".half-label").forEach((n) => n.remove());
  if (!halves) return;
  const g = calendarGeom(y, { x: 0, y: 0, w: s.offsetWidth, h: s.offsetHeight }, { halves: true });
  for (const l of g.labels) {
    const el = h("span", { class: "half-label", text: l.text, attrs: { "aria-hidden": "true" } });
    el.style.left = `${l.dx}px`;
    el.style.top = `${l.dy}px`;
    s.append(el);
  }
}

/** A calendar slot measured against the room the words leave. On phones the year is two stacked half-years. */
export function fitCalendar(s: HTMLElement, y: layout.Year): boolean {
  const halves = layout.onPhone();
  fit(s, (room) => layout.calendarSize(y, room, halves));
  halfLabels(s, y, halves);
  return halves;
}

/** A calendar slot sized by the width it is given (landing, compare): on phones two stacked half-years, else the CSS decides. */
export function fitCalendarWidth(s: HTMLElement, y: layout.Year): boolean {
  const halves = layout.onPhone();
  if (halves) {
    const w = (s.parentElement ?? s).clientWidth;
    const n = layout.calendarSize(y, { w, h: 9999 }, true);
    s.style.width = `${Math.round(n.w)}px`;
    s.style.height = `${Math.round(n.h)}px`;
  } else if (s.classList.contains("slot-fit")) {
    const w = (s.parentElement ?? s).clientWidth;
    const n = layout.calendarSize(y, { w, h: w });
    s.style.width = `${Math.round(n.w)}px`;
    s.style.height = `${Math.round(n.h)}px`;
  } else {
    s.style.width = "";
    s.style.height = "";
  }
  halfLabels(s, y, halves);
  return halves;
}

export const eyebrow = (text: string) => h("p", { class: "eyebrow", text });
export const headline = (text: string) => h("h2", { class: "headline", text });
export const caption = (text: string) => h("p", { class: "caption", text });

/** A layer of labels in viewport coordinates, under the field. */
export function marksLayer(): HTMLElement {
  return h("div", { class: "marks", attrs: { "aria-hidden": "true" } });
}

type Anchor = "c" | "l" | "r";

/** `above` hangs the label up from y, so y is the edge it must clear: 8px of gap is the caller's to leave. */
export function mark(layer: HTMLElement, text: string, x: number, y: number, opts: { anchor?: Anchor; cls?: string; above?: boolean } = {}): HTMLElement {
  const el = h("span", { class: `mark m-${opts.anchor ?? "c"} ${opts.cls ?? ""} ${opts.above ? "up" : ""}`.trim(), text });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer.append(el);
  // A label never leaves the screen: slide it back in when its anchor would push it past an edge.
  const r = el.getBoundingClientRect();
  if (r.width > 0) {
    const room = document.documentElement.clientWidth - 8;
    if (r.right > room) el.style.left = `${x - (r.right - room)}px`;
    else if (r.left < 8) el.style.left = `${x + (8 - r.left)}px`;
  }
  return el;
}

export const empty = (r: Recap) => r.totals.contributions === 0;
export const AXIS_GAP = 8;
