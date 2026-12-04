// Stacks blocks down a column (or a box) and shares out the spare height. A template is a list of
// blocks; the format only changes the box and the sizes, so each shape restacks instead of scaling.

import type { G, Pal } from "./draw";
import type { Rect } from "./spec";

export interface Block {
  /** Height this block needs. */
  h: number;
  /** Takes the spare height in this proportion; the block grows to `h` at least. */
  flex?: number;
  /** Names a block so the plan can report where it ended up. */
  tag?: string;
  draw(g: G, pal: Pal, at: Rect): void;
}

export interface Placed {
  block: Block;
  at: Rect;
}

/** Places the blocks top to bottom in `box`. Spare height goes to flex blocks, else to the gaps (to a limit). */
export function flow(blocks: Block[], box: Rect, gapMin = 36, gapMax = 96): Placed[] {
  if (!blocks.length) return [];
  const fixed = blocks.reduce((a, b) => a + b.h, 0);
  const weight = blocks.reduce((a, b) => a + (b.flex ?? 0), 0);
  const free = box.h - fixed - gapMin * (blocks.length - 1);
  let gap = gapMin;
  let extra = 0;
  let y = box.y;
  if (weight > 0) extra = Math.max(0, free);
  else if (blocks.length > 1) {
    gap = gapMin + Math.min(Math.max(0, free) / (blocks.length - 1), gapMax - gapMin);
    y += Math.max(0, box.h - fixed - gap * (blocks.length - 1)) / 2;
  }
  return blocks.map((block) => {
    const h = block.h + (weight > 0 ? (extra * (block.flex ?? 0)) / weight : 0);
    const at = { x: box.x, y, w: box.w, h };
    y += h + gap;
    return { block, at };
  });
}

export const paintPlaced = (g: G, pal: Pal, placed: Placed[]): void => placed.forEach(({ block, at }) => block.draw(g, pal, at));
