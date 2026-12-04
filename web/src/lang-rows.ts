// Languages as labelled rows of cells: a swatch and name on the left, the share on the right,
// and between them as many day cells as that share earns, in the language's colour.
// Used by the story, the comparison and the poster, so a colour always has its name beside it.

import type { Recap } from "./api";
import { h } from "./anim";
import type { Target, Tone } from "./field";
import { INK, type Box } from "./layouts";

export interface LangRow {
  name: string;
  /** A colour GitHub gave the language: data, not theme. Null for "Other". */
  color: string | null;
  /** Percent of the person's code, 0 to 100. */
  share: number;
  /** "shared": both people use it. "own": only this person. "other": the rest, summed. */
  state: "shared" | "own" | "other";
}

const TOP = 5;

const other = (rest: Recap["languages"]): LangRow[] => {
  const share = rest.reduce((a, l) => a + l.share, 0);
  return share > 0 ? [{ name: "Other", color: null, share, state: "other" }] : [];
};

/** The top five by share, then "Other" for whatever remains. */
export function rowsOf(r: Recap): LangRow[] {
  const sorted = [...r.languages].sort((a, b) => b.share - a.share);
  return [...sorted.slice(0, TOP).map((l): LangRow => ({ name: l.name, color: l.color, share: l.share, state: "own" })), ...other(sorted.slice(TOP))];
}

/** Two people's rows. Languages both use come first, on the same row index in both columns. */
export function pairRows(a: Recap, b: Recap): { a: LangRow[]; b: LangRow[]; shared: string[] } {
  const share = (r: Recap, name: string) => r.languages.find((l) => l.name === name)?.share ?? 0;
  const shared = a.languages
    .filter((l) => b.languages.some((m) => m.name === l.name))
    .map((l) => l.name)
    .sort((x, y) => share(b, y) + share(a, y) - (share(b, x) + share(a, x)));
  const one = (r: Recap): LangRow[] => {
    const head = shared.map((name): LangRow => ({ name, color: r.languages.find((l) => l.name === name)?.color ?? null, share: share(r, name), state: "shared" }));
    const rest = r.languages.filter((l) => !shared.includes(l.name)).sort((x, y) => y.share - x.share);
    const room = Math.max(0, Math.max(TOP, shared.length) - shared.length);
    return [...head, ...rest.slice(0, room).map((l): LangRow => ({ name: l.name, color: l.color, share: l.share, state: "own" })), ...other(rest.slice(room))];
  };
  return { a: one(a), b: one(b), shared };
}

const pct = (n: number) => (n > 0 && n < 1 ? "<1%" : `${Math.round(n)}%`);

export interface RowsView {
  el: HTMLElement;
  /** Where each row's cells go, in row order. */
  tracks: HTMLElement[];
}

/** The DOM for the rows. `compare` adds a "Both" tag to shared rows. */
export function rowsEl(rows: LangRow[], opts: { compare?: boolean } = {}): RowsView {
  const tracks: HTMLElement[] = [];
  const list = h("ol", { class: "lang-rows" });
  for (const row of rows) {
    const track = h("div", { class: "lang-track", attrs: { "aria-hidden": "true" } });
    tracks.push(track);
    const dot = h("i", { class: "lang-dot", attrs: { "aria-hidden": "true" } });
    if (row.color) dot.style.setProperty("--c", row.color);
    const end = h("span", { class: "lang-end" }, h("span", { class: "lang-share mono", text: pct(row.share) }));
    if (opts.compare && row.state === "shared") end.append(h("span", { class: "tag", text: "Both" }));
    list.append(h("li", { class: `lang-row is-${row.state}` }, h("span", { class: "lang-name" }, dot, h("span", { class: "lang-text", text: row.name })), track, end));
  }
  return { el: list, tracks };
}

/**
 * One run of square cells per row, as long as its share, on a scale where the largest share
 * fills the track. `max` lets two people share one scale. Rows that are only one person's
 * draw as ghost cells in a comparison. Returns exactly `total` targets; spare cells fade.
 */
export function langRuns(rows: LangRow[], tracks: Box[], total: number, opts: { max?: number; compare?: boolean; size?: number } = {}): Target[] {
  const out: Target[] = Array.from({ length: total }, () => ({ x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true }));
  const max = Math.max(1, opts.max ?? Math.max(...rows.map((r) => r.share), 1));
  let next = 0;
  rows.forEach((row, i) => {
    const t = tracks[i];
    if (!t) return;
    const size = Math.max(2, Math.min(t.h * 0.7, opts.size ?? 14));
    const pitch = size * 1.28;
    const cap = Math.max(1, Math.min(Math.floor(t.w / pitch), Math.floor((total * max) / 100)));
    const cells = Math.max(1, Math.round((row.share / max) * cap));
    const tone: Tone = opts.compare && row.state !== "shared" ? { ghost: true } : row.color ? { hex: row.color } : { ink: INK[1] };
    for (let j = 0; j < cells && next < total; j++, next++) out[next] = { x: t.x + pitch * (j + 0.5), y: t.y + t.h / 2, w: size, h: size, tone };
  });
  return out;
}
