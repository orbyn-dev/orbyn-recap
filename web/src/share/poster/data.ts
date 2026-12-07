// What a poster says about a year, in plain words. Shared by every template and by the share text.

import type { Recap } from "../../data/api";
import { MONTHS, MONTHS_LONG, WEEKDAYS, fmt, prettyDate } from "../../ui/anim";
import { argmax } from "../../field/layouts";

// ---- The numbers a poster can show: a fixed catalogue, the person picks up to six ----

export type StatId = "contributions" | "yoy" | "streak" | "language" | "peak_month" | "best_day" | "pull_requests" | "reviews" | "issues" | "commits" | "active_days" | "repositories" | "stars_given" | "stars_earned" | "stars_worked_on";

export const MAX_STATS = 6;
const CATALOGUE: StatId[] = ["contributions", "yoy", "streak", "language", "peak_month", "best_day", "pull_requests", "reviews", "issues", "commits", "active_days", "repositories", "stars_earned", "stars_worked_on", "stars_given"];
const DEFAULT: StatId[] = ["contributions", "streak", "language", "peak_month", "best_day", "pull_requests"];

/** Last year's contributions over the same dates, when there is something to compare with. */
const previousOf = (r: Recap) => (r.previous && r.previous.contributions > 0 ? r.previous : null);

/** The change on last year as a short figure: "+38%", "−12%", "Same", or "3×" for big jumps. Null with nothing to compare. */
export function yoyFigure(r: Recap): string | null {
  const prev = previousOf(r);
  if (!prev) return null;
  const ratio = r.totals.contributions / prev.contributions;
  if (ratio >= 10) return `${Math.floor(ratio)}×`;
  const pct = Math.round((ratio - 1) * 100);
  return pct === 0 ? "Same" : pct > 0 ? `+${fmt(pct)}%` : `−${fmt(-pct)}%`;
}

/** The label under the year-on-year figure, and on its chip. */
export const yoyLabel = (r: Recap): string => `vs ${r.previous?.year ?? r.year - 1}`;

/** The stats this year can show, in catalogue order. */
export const availableStats = (r: Recap): StatId[] =>
  CATALOGUE.filter((id) => (id === "yoy" ? previousOf(r) : id === "stars_earned" ? typeof r.stars_earned === "number" : id === "stars_worked_on" ? typeof r.stars_worked_on === "number" : true));

/** The six a poster starts with. Last year's change takes Best day's place when there is one. */
export const defaultStats = (r: Recap): StatId[] => (previousOf(r) ? ["contributions", "yoy", "streak", "language", "peak_month", "pull_requests"] : DEFAULT);

/** Reads a picked list (from an address), keeping known, available ids, catalogue order, at most six. Null when nothing usable. */
export function parseStats(r: Recap, raw: string | null | undefined): StatId[] | null {
  if (!raw) return null;
  const want = new Set(raw.split(","));
  const ids = availableStats(r).filter((id) => want.has(id)).slice(0, MAX_STATS);
  return ids.length ? ids : null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/** One stat as [label, value]. */
export function statOf(r: Recap, id: StatId): [string, string] {
  const quiet = r.totals.contributions === 0;
  const t = r.totals;
  switch (id) {
    case "contributions": return ["Contributions", fmt(t.contributions)];
    case "yoy": return [yoyLabel(r), yoyFigure(r) ?? "None"];
    case "streak": return ["Longest streak", plural(r.longest_streak.days, "day")];
    case "language": return ["Top language", r.languages[0]?.name ?? "None"];
    case "peak_month": return ["Peak month", quiet ? "None" : (MONTHS[argmax(r.months)] ?? "None")];
    case "best_day": return ["Best day", quiet ? "None" : (WEEKDAYS[argmax(r.weekdays)] ?? "None")];
    case "pull_requests": return ["Pull requests", fmt(t.pull_requests)];
    case "reviews": return ["Reviews", fmt(t.reviews)];
    case "issues": return ["Issues", fmt(t.issues)];
    case "commits": return ["Commits", fmt(t.commits)];
    case "active_days": return ["Active days", fmt(r.active_days)];
    case "repositories": return ["Repositories", fmt(t.repositories)];
    case "stars_given": return ["Stars given", fmt(t.stars_given)];
    case "stars_earned": return ["Stars on repos", fmt(r.stars_earned ?? 0)];
    case "stars_worked_on": return ["Stars incl. shared", fmt(r.stars_worked_on ?? 0)];
  }
}

/** Chip names that say more than the poster's label has room for. */
const CHIP_NAMES: Partial<Record<StatId, string>> = { stars_worked_on: "Stars on repos you work on" };

/** Shorter poster labels for narrow columns. */
export const SHORT_LABELS: Record<string, string> = { "Stars incl. shared": "Shared stars", "Stars on repos": "Own stars" };

/** The name of a stat on its picker chip. */
export const statName = (r: Recap, id: StatId): string => CHIP_NAMES[id] ?? statOf(r, id)[0];

export function statsOf(r: Recap, ids: StatId[] = defaultStats(r)): [string, string][] {
  return ids.map((id) => statOf(r, id));
}

// ---- Badges: milestones read from the year, at most three, strongest first ----

export function badgesOf(r: Recap): string[] {
  const t = r.totals;
  const out: string[] = [];
  const prev = previousOf(r);
  if (t.contributions >= 5000) out.push("5,000+ contributions");
  else if (t.contributions >= 1000) out.push("1,000+ contributions");
  if (r.longest_streak.days >= 100) out.push("100-day streak");
  else if (r.longest_streak.days >= 30) out.push("30-day streak");
  if (prev && t.contributions >= prev.contributions * 2) out.push(`${fmt(Math.floor(t.contributions / prev.contributions))}× ${prev.year}`);
  if (r.active_days >= 200) out.push("200 active days");
  // Every month so far: the months the calendar covers all have activity.
  const months = new Set(r.calendar.map((d) => d.date.slice(5, 7))).size;
  if (months >= 6 && r.months.slice(0, months).every((n) => n > 0)) out.push(months === 12 ? "Every month" : "Every month so far");
  if (r.languages.filter((l) => l.share >= 2).length >= 5) out.push("Polyglot");
  if (t.reviews >= 100) out.push("100+ reviews");
  if (t.pull_requests >= 100) out.push("100+ pull requests");
  return out.slice(0, 3);
}

/** Public GitHub profile achievements formatted for poster pills. */
export function achievementsOf(r: Recap): string[] {
  return (r.achievements ?? []).map((a) => (a.tier > 1 ? `${a.name} ×${a.tier}` : a.name));
}

/** The line in the corner of every poster. */
export const yearLine = (r: Recap): string => String(r.year);

/** The handle at the foot of a poster. */
export const footLine = (r: Recap): string => `@${r.login}`;

export const topLanguageLine = (r: Recap): string => (r.languages[0] ? `Mostly ${r.languages[0].name}.` : "No language data this year.");

export function rhythmLines(r: Recap): string[] {
  if (r.totals.contributions === 0) return ["Nothing to chart this year."];
  return [`${WEEKDAYS[argmax(r.weekdays)]}s were your busiest day.`, `${MONTHS_LONG[argmax(r.months)]} was your busiest month.`];
}

export function busiestLine(r: Recap): string | null {
  const d = r.busiest_day;
  return d && d.count > 0 ? `Busiest day: ${prettyDate(d.date)} · ${fmt(d.count)}` : null;
}

/** The sentence a share starts from. Plain words, no hashtags or emoji. */
export function shareText(r: Recap): string {
  const parts = [`${fmt(r.totals.contributions)} contributions`];
  if (r.longest_streak.days > 1) parts.push(`a ${fmt(r.longest_streak.days)}-day streak`);
  if (r.languages[0]) parts.push(`mostly ${r.languages[0].name}`);
  return `My ${r.year} on GitHub: ${parts.join(", ")}.${yoySentence(r)}`;
}

/** " 38% more than in 2025." with a leading space, or "" with nothing to compare. */
function yoySentence(r: Recap): string {
  const prev = previousOf(r);
  if (!prev) return "";
  const pct = Math.round((r.totals.contributions / prev.contributions - 1) * 100);
  if (pct === 0) return "";
  const when = prev.through ? `at this point in ${prev.year}` : `in ${prev.year}`;
  return ` ${fmt(Math.abs(pct))}% ${pct > 0 ? "more" : "fewer"} than ${when}.`;
}
