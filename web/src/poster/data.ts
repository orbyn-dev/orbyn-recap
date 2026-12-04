// What a poster says about a year, in plain words. Shared by every template and by the share text.

import type { Recap } from "../api";
import { isSample } from "../api";
import { MONTHS, MONTHS_LONG, WEEKDAYS, fmt, prettyDate } from "../anim";
import { argmax } from "../layouts";

export function statsOf(r: Recap): [string, string][] {
  const quiet = r.totals.contributions === 0;
  return [
    ["Contributions", fmt(r.totals.contributions)],
    ["Longest streak", `${fmt(r.longest_streak.days)} ${r.longest_streak.days === 1 ? "day" : "days"}`],
    ["Top language", r.languages[0]?.name ?? "None"],
    ["Peak month", quiet ? "None" : (MONTHS[argmax(r.months)] ?? "None")],
    ["Best day", quiet ? "None" : (WEEKDAYS[argmax(r.weekdays)] ?? "None")],
    ["Pull requests", fmt(r.totals.pull_requests)],
  ];
}

/** The line in the corner of every poster: the year, and what kind of data it is. */
export const yearLine = (r: Recap): string => (isSample(r) ? `Sample data · ${r.year}` : String(r.year));

/** The handle at the foot of a poster. The sample is never a real account. */
export const footLine = (r: Recap): string => (isSample(r) ? "Sample data" : `@${r.login}`);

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
  return `My ${r.year} on GitHub: ${parts.join(", ")}.`;
}
