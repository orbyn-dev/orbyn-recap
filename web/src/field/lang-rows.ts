// Languages as labelled rows of cells: a swatch and name on the left, the share on the right,
// and between them as many day cells as that share earns, in the language's colour.
// Used by the story, the comparison and the poster, so a colour always has its name beside it.

import type { Recap } from "../data/api";
import { h } from "../ui/anim";
import type { Target, Tone } from "./field";
import { INK, type Box } from "./layouts";

export interface LangRow {
  name: string;
  /** A colour GitHub gave the language: data, not theme. Null for "Other". */
  color: string | null;
  /** Percent of the person's code, 0 to 100. */
  share: number;
  /** "shared": both people use it. "own": only this person. "absent": only the other person, drawn as a ghost. "other": the rest, summed. */
  state: "shared" | "own" | "absent" | "other";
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

/**
 * Two people's rows, on the same index in both columns. Languages both use come first. A
 * language only one person has is that person's row ("own") and a ghost row ("absent") in
 * the other column.
 */
export function pairRows(a: Recap, b: Recap): { a: LangRow[]; b: LangRow[]; shared: string[] } {
  const find = (r: Recap, name: string) => r.languages.find((l) => l.name === name);
  const share = (r: Recap, name: string) => find(r, name)?.share ?? 0;
  const shared = a.languages
    .filter((l) => find(b, l.name))
    .map((l) => l.name)
    .sort((x, y) => share(b, y) + share(a, y) - (share(b, x) + share(a, x)));
  const room = Math.max(0, TOP - shared.length);
  const mine = a.languages.filter((l) => !shared.includes(l.name)).map((l) => ({ l, who: "a" as const }));
  const theirs = b.languages.filter((l) => !shared.includes(l.name)).map((l) => ({ l, who: "b" as const }));
  const own = [...mine, ...theirs].sort((x, y) => y.l.share - x.l.share);
  const shown = own.slice(0, room);
  const left = (who: "a" | "b") => own.slice(room).filter((o) => o.who === who).map((o) => o.l);
  const column = (who: "a" | "b", r: Recap): LangRow[] => [
    ...shared.map((name): LangRow => ({ name, color: find(r, name)?.color ?? null, share: share(r, name), state: "shared" })),
    ...shown.map((o): LangRow => ({ name: o.l.name, color: o.l.color, share: o.l.share, state: o.who === who ? "own" : "absent" })),
    ...other(left(who)),
  ];
  return { a: column("a", a), b: column("b", b), shared };
}

const pct = (n: number) => (n > 0 && n < 1 ? "<1%" : `${Math.round(n)}%`);

export interface RowsView {
  el: HTMLElement;
  /** Where each row's cells go, in row order. */
  tracks: HTMLElement[];
}

/** The DOM for the rows. In a comparison, `login` tags the rows only this person has. */
export function rowsEl(rows: LangRow[], opts: { login?: string; most?: number } = {}): RowsView {
  const tracks: HTMLElement[] = [];
  const list = h("ol", { class: "lang-rows" });
  // The run column is as wide as the longest run, so every share sits 16px after it, in one column.
  const most = Math.max(1, opts.most ?? Math.max(...rows.map((r) => cellsFor(r.share))));
  list.style.setProperty("--run", `${(most * RUN_CELL * RUN_PITCH).toFixed(2)}px`);
  for (const row of rows) {
    const track = h("div", { class: "lang-track", attrs: { "aria-hidden": "true" } });
    tracks.push(track);
    const dot = h("i", { class: "lang-dot", attrs: { "aria-hidden": "true" } });
    if (row.color) dot.style.setProperty("--c", row.color);
    const end = h("span", { class: "lang-end" }, h("span", { class: "lang-share mono", text: row.state === "absent" ? "" : pct(row.share) }));
    if (opts.login && row.state === "own") end.append(h("span", { class: "tag", text: `Only ${opts.login}` }));
    list.append(h("li", { class: `lang-row is-${row.state}` }, h("span", { class: "lang-name" }, dot, h("span", { class: "lang-text", text: row.name })), track, end));
  }
  return { el: list, tracks };
}

/** The widest a run's cell is and the step to the next, as langRuns draws them. */
const RUN_CELL = 14;
const RUN_PITCH = 1.28;

/** One cell per five percent, at least one for anything above zero. The same on every row. */
export const cellsFor = (share: number): number => (share > 0 ? Math.max(1, Math.round(share / 5)) : 0);

/**
 * One run of square cells per row, one cell per five percent, so the count reads as the share.
 * The cell size comes from the row height and shrinks, equally for every row, until the longest
 * run fits. `most` lets two columns use one size. Rows only the other person has draw as ghost
 * cells. Returns exactly `total` targets; spare cells fade.
 */
export function langRuns(rows: LangRow[], tracks: Box[], total: number, opts: { most?: number; size?: number } = {}): Target[] {
  const out: Target[] = Array.from({ length: total }, () => ({ x: 0, y: 0, w: 0, h: 0, tone: { ghost: true }, hold: true }));
  const most = Math.max(1, opts.most ?? Math.max(...rows.map((r) => cellsFor(r.share))));
  const t0 = tracks.find(Boolean);
  if (!t0) return out;
  const room = Math.min(...tracks.map((t) => t.w));
  const size = Math.max(2, Math.min(t0.h * 0.7, opts.size ?? 14, room / (most * 1.28)));
  const pitch = size * 1.28;
  let next = 0;
  rows.forEach((row, i) => {
    const t = tracks[i];
    if (!t) return;
    const tone: Tone = row.state === "absent" ? { ghost: true } : row.color ? { hex: row.color } : { ink: INK[1] };
    for (let j = 0, n = cellsFor(row.share); j < n && next < total; j++, next++) out[next] = { x: t.x + pitch * (j + 0.5), y: t.y + t.h / 2, w: size, h: size, tone };
  });
  return out;
}
