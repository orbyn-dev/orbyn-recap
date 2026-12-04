// What the comparison says about two recaps. Pure data and copy, no DOM.
// Person A is always ink and person B is always the highlight; this file never names a colour.

import type { Recap } from "./api";
import { levels } from "./layouts";

export interface Pair {
  a: Recap;
  b: Recap;
}

export type Person = "a" | "b";

export const fmt = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
export const handle = (r: Recap) => `@${r.login}`;
export const display = (r: Recap) => r.name ?? `@${r.login}`;
export const person = (p: Pair, who: Person): Recap => (who === "a" ? p.a : p.b);

export interface ScoreRow {
  id: string;
  label: string;
  a: number;
  b: number;
}

/** The six rows of the scorecard, in the order the design record lists them. */
export function scorecard({ a, b }: Pair): ScoreRow[] {
  return [
    { id: "contributions", label: "Contributions", a: a.totals.contributions, b: b.totals.contributions },
    { id: "active", label: "Active days", a: a.active_days, b: b.active_days },
    { id: "streak", label: "Longest streak", a: a.longest_streak.days, b: b.longest_streak.days },
    { id: "prs", label: "Pull requests", a: a.totals.pull_requests, b: b.totals.pull_requests },
    { id: "reviews", label: "Reviews", a: a.totals.reviews, b: b.totals.reviews },
    { id: "stars", label: "Stars given", a: a.totals.stars_given, b: b.totals.stars_given },
  ];
}

/** Who has more of a row, or null when they are level. Never a verdict, only a fact. */
export const leader = (row: Pick<ScoreRow, "a" | "b">): Person | null => (row.a === row.b ? null : row.a > row.b ? "a" : "b");

/** Ink levels on one scale: quartiles of both people's active days together. */
export function sharedLevels({ a, b }: Pair): { a: number[]; b: number[] } {
  const all = levels({ calendar: [...a.calendar, ...b.calendar] });
  return { a: all.slice(0, a.calendar.length), b: all.slice(a.calendar.length) };
}

/** Names of languages both people used, in A's order. */
export function sharedLanguages({ a, b }: Pair): string[] {
  const theirs = new Set(b.languages.map((l) => l.name));
  return a.languages.filter((l) => theirs.has(l.name)).map((l) => l.name);
}

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The languages scene's headline: the shared languages, named. */
export function languageHeadline(p: Pair): string {
  if (!p.a.languages.length || !p.b.languages.length) return "Not enough language data to compare.";
  const shared = sharedLanguages(p);
  if (shared.length === 0) return "No languages in common this year.";
  if (shared.length <= 3) return `You both write ${list(shared)}.`;
  return `You both write ${list(shared.slice(0, 3))} and ${shared.length - 3} more.`;
}

/** Same pair, same year; "Swap" and the share link both read it back. */
export function compareHref(a: string, b: string, year: number | null): string {
  return `/compare/${encodeURIComponent(a)}/${encodeURIComponent(b)}${year ? `?year=${year}` : ""}`;
}
