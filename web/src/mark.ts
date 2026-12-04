// The Recap mark in the page: a 4×4 rising streak of days. Geometry is the hand-set 24 grid of
// web/scripts/brand.mjs (docs/design.md, "Brand"). Ink follows the theme and the top-right day is the live --hl.

import { h, reduced } from "./anim";

const N = 4;
const CELL = 5;
const GAP = 1;
const ORIGIN = 0.5;
const RADIUS = 1.2;
/** Ink alpha by level, 0 to 5. Level 6, the top-right day, is the accent. */
const ALPHAS = [0.14, 0.14, 0.3, 0.52, 0.76, 1];
/** The distinct steps of that ramp, for lighting a cell up one level. */
const RAMP = [0.14, 0.3, 0.52, 0.76, 1];
const STAGGER_MS = 40;
const STEP_MS = 240;
const SVG_NS = "http://www.w3.org/2000/svg";

/** The mark at `size` px. Decorative: the link around it carries the name. */
export function markEl(size: number): HTMLSpanElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  for (let row = 0; row < N; row++) {
    for (let col = 0; col < N; col++) {
      const level = col + (N - 1 - row);
      const r = document.createElementNS(SVG_NS, "rect");
      r.setAttribute("x", String(ORIGIN + col * (CELL + GAP)));
      r.setAttribute("y", String(ORIGIN + row * (CELL + GAP)));
      r.setAttribute("width", String(CELL));
      r.setAttribute("height", String(CELL));
      r.setAttribute("rx", String(RADIUS));
      r.dataset.level = String(level);
      if (level === 2 * (N - 1)) r.setAttribute("fill", "var(--hl)");
      else {
        r.setAttribute("fill", "var(--th-text-heading)");
        r.setAttribute("fill-opacity", String(ALPHAS[level]));
      }
      svg.append(r);
    }
  }
  return h("span", { class: "mark-logo" }, svg);
}

/** Cells step up one level and back in level order, 40ms apart, then the accent day pulses: 480ms in all. */
export function playMark(mark: HTMLElement): void {
  if (reduced() || mark.dataset.playing) return;
  mark.dataset.playing = "1";
  const runs: Animation[] = [];
  for (const r of mark.querySelectorAll<SVGRectElement>("rect")) {
    const level = Number(r.dataset.level);
    if (level === 2 * (N - 1)) {
      runs.push(r.animate([{ fillOpacity: 1 }, { fillOpacity: 0.35 }, { fillOpacity: 1 }], { duration: STEP_MS, delay: STEP_MS, easing: "ease-in-out" }));
    } else {
      const base = ALPHAS[level]!;
      const up = RAMP.find((v) => v > base) ?? 1;
      if (up === base) continue;
      runs.push(r.animate([{ fillOpacity: base }, { fillOpacity: up }, { fillOpacity: base }], { duration: STEP_MS, delay: level * STAGGER_MS, easing: "ease-in-out" }));
    }
  }
  void Promise.allSettled(runs.map((a) => a.finished)).then(() => delete mark.dataset.playing);
}

let first = true;

/** Plays the mark on hover and focus of its link, and once when the page loads. */
export function wireMark(link: HTMLElement, mark: HTMLElement): void {
  const play = () => playMark(mark);
  link.addEventListener("pointerenter", play);
  link.addEventListener("focusin", play);
  if (first) {
    first = false;
    window.setTimeout(() => mark.isConnected && play(), 300);
  }
}
