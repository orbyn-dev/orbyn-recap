// Shared geometry: boxes, ink levels and the cell-size cap every layout uses.

import type { Recap } from "../../data/api";
import type { Tone } from "../field";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Year = Pick<Recap, "calendar">;

/** Ink alpha for each quartile of active days. */
export const INK = [0.3, 0.52, 0.76, 1] as const;

/** Largest cell on screen: 28px on desktop, 14px on phones. A drawn cell is 0.8 of its pitch. */
export const maxPitch = (): number => (window.matchMedia("(max-width: 640px)").matches ? 14 : 28) / 0.8;

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** Where an element sits ignoring transforms, so a row still rising in is measured where it will rest. */
export function layoutBox(el: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent: Element | null = node.offsetParent;
    if (parent) {
      x += parent.clientLeft;
      y += parent.clientTop;
    }
    node = parent as HTMLElement | null;
  }
  return { x: x - window.scrollX, y: y - window.scrollY, w: el.offsetWidth, h: el.offsetHeight };
}

/** Quartile level of each day among active days. 0 means no contributions, 1 to 4 otherwise. */
export function levels(y: Year): number[] {
  const active = y.calendar.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
  const at = (p: number) => active[Math.min(active.length - 1, Math.floor(p * active.length))] ?? 0;
  const cuts = [at(0.25), at(0.5), at(0.75)];
  return y.calendar.map((d) => (d.count === 0 ? 0 : 1 + cuts.filter((c) => d.count > c).length));
}

export const levelTone = (level: number): Tone => (level === 0 ? { ghost: true } : { ink: INK[level - 1]! });

export const onPhone = (): boolean => window.matchMedia("(max-width: 640px)").matches;

export const argmax = (xs: number[]): number => (xs.length ? xs.indexOf(Math.max(...xs)) : 0);
