/** Turns raw GitHub data into the recap the web client animates. Pure: no network, no clock. */

import { type RawUser, contributionsBetween, fetchAchievements, starsEarned, starsGiven, userYear } from "./github.js";

const TOP_LANGUAGES = 6;
const TOP_REPOS = 5;
const FALLBACK_COLOR = "#8b8fa3";

export interface Day {
  date: string;
  count: number;
  weekday: number;
}
export interface Totals {
  contributions: number;
  commits: number;
  pull_requests: number;
  issues: number;
  reviews: number;
  private_contributions: number;
  repositories: number;
  stars_given: number;
  followers: number;
}
export interface Streak {
  days: number;
  start: string | null;
  end: string | null;
}
export interface Language {
  name: string;
  color: string;
  /** Percent of weighted commits, rounded to one decimal. */
  share: number;
}
export interface Repo {
  name: string;
  commits: number;
  stars: number;
  language: string | null;
  color: string;
  private: boolean;
}
export interface Persona {
  id: string;
  title: string;
  line: string;
}
export interface Achievement {
  slug: string;
  name: string;
  tier: number;
}
/** The year before, over the same dates: the whole year, or up to today's date while the year is still running. */
export interface Previous {
  year: number;
  contributions: number;
  /** "MM-DD" when only part of the year is compared, else null. */
  through: string | null;
}
export interface Recap {
  login: string;
  name: string | null;
  avatar_url: string;
  year: number;
  totals: Totals;
  calendar: Day[];
  /** Sunday first, like GitHub's calendar. */
  weekdays: number[];
  months: number[];
  /** Days with contributions per weekday, indexed like `weekdays`. */
  weekday_active_days: number[];
  /** Days with contributions per month, January first. */
  month_active_days: number[];
  active_days: number;
  busiest_day: Day | null;
  longest_streak: Streak;
  languages: Language[];
  top_repos: Repo[];
  persona: Persona;
  /** Null when the lookup failed. */
  previous: Previous | null;
  /** Stars on the person's own public repositories, all time. Null when the lookup failed. */
  stars_earned: number | null;
  /** Stars on every public repository they own, belong to through an organization, or collaborate on. Null when the lookup failed. */
  stars_worked_on: number | null;
  /** Public GitHub profile achievements, omitted when none are found. */
  achievements?: Achievement[];
}

/** The dates to compare with: the year before, cut at today's month and day while `year` is the current one. */
export function previousRange(year: number, now: Date): { from: string; to: string; through: string | null } {
  const prev = year - 1;
  const running = now.getUTCFullYear() === year;
  let through = running ? now.toISOString().slice(5, 10) : null;
  if (through === "02-29") through = "02-28";
  return { from: `${prev}-01-01T00:00:00Z`, to: `${prev}-${through ?? "12-31"}T23:59:59Z`, through };
}

/** Reads a user's year from GitHub and builds the recap. A failed star lookup counts 0. */
export async function loadRecap(token: string, login: string, year: number, now = new Date()): Promise<Recap> {
  const range = previousRange(year, now);
  const [user, stars, before, earned, achievements] = await Promise.all([
    userYear(token, login, year),
    starsGiven(token, login, year).catch((e: unknown) => {
      console.warn("stars lookup failed:", e instanceof Error ? e.message : "unknown");
      return 0;
    }),
    contributionsBetween(token, login, range.from, range.to).catch((e: unknown) => {
      console.warn("previous year lookup failed:", e instanceof Error ? e.message : "unknown");
      return null;
    }),
    starsEarned(token, login).catch((e: unknown) => {
      console.warn("stars earned lookup failed:", e instanceof Error ? e.message : "unknown");
      return null;
    }),
    fetchAchievements(login).catch(() => []),
  ]);
  const recap = build(user, year, stars);
  recap.stars_earned = earned?.own ?? null;
  recap.stars_worked_on = earned?.workedOn ?? null;
  recap.previous = before === null ? null : { year: year - 1, contributions: before, through: range.through };
  if (achievements.length) recap.achievements = achievements;
  return recap;
}

export function build(user: RawUser, year: number, stars: number): Recap {
  const c = user.contributionsCollection;
  const prefix = `${year}-`;
  const calendar: Day[] = c.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.date.startsWith(prefix))
    .map((d) => ({ date: d.date, count: d.contributionCount, weekday: Math.min(d.weekday, 6) }));

  const totals: Totals = {
    contributions: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    pull_requests: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    reviews: c.totalPullRequestReviewContributions,
    private_contributions: c.restrictedContributionsCount,
    repositories: c.totalRepositoriesWithContributedCommits,
    stars_given: stars,
    followers: user.followers.totalCount,
  };
  return fromParts(user.login, user.name, user.avatarUrl, year, totals, calendar, languages(user), topRepos(user));
}

export function fromParts(
  login: string,
  name: string | null,
  avatarUrl: string,
  year: number,
  totals: Totals,
  calendar: Day[],
  langs: Language[],
  repos: Repo[],
): Recap {
  const weekdays = new Array<number>(7).fill(0);
  const months = new Array<number>(12).fill(0);
  const weekdayActive = new Array<number>(7).fill(0);
  const monthActive = new Array<number>(12).fill(0);
  let activeDays = 0;
  for (const day of calendar) {
    const active = day.count > 0 ? 1 : 0;
    weekdays[day.weekday] = (weekdays[day.weekday] ?? 0) + day.count;
    weekdayActive[day.weekday] = (weekdayActive[day.weekday] ?? 0) + active;
    const m = Number.parseInt(day.date.slice(5, 7), 10);
    if (m >= 1 && m <= 12) {
      months[m - 1] = (months[m - 1] ?? 0) + day.count;
      monthActive[m - 1] = (monthActive[m - 1] ?? 0) + active;
    }
    activeDays += active;
  }
  // The busiest day has the most contributions; a tie goes to the earlier date.
  let busiest: Day | null = null;
  for (const d of calendar) {
    if (d.count > 0 && (!busiest || d.count > busiest.count || (d.count === busiest.count && d.date < busiest.date))) {
      busiest = d;
    }
  }
  const streak = longestStreak(calendar);
  return {
    login,
    name,
    avatar_url: avatarUrl,
    year,
    totals,
    calendar,
    weekdays,
    months,
    weekday_active_days: weekdayActive,
    month_active_days: monthActive,
    active_days: activeDays,
    busiest_day: busiest,
    longest_streak: streak,
    languages: langs,
    top_repos: repos,
    persona: persona(totals, weekdays, activeDays, streak, busiest),
    previous: null,
    stars_earned: null,
    stars_worked_on: null,
  };
}

/** The calendar is contiguous, so a streak is a run of non-zero days. */
export function longestStreak(calendar: Day[]): Streak {
  let best: Streak = { days: 0, start: null, end: null };
  let runStart: number | null = null;
  calendar.forEach((day, i) => {
    if (day.count === 0) {
      runStart = null;
      return;
    }
    runStart ??= i;
    const len = i - runStart + 1;
    if (len > best.days) best = { days: len, start: calendar[runStart]?.date ?? null, end: day.date };
  });
  return best;
}

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Spreads each repository's commits across its languages by code size. */
function languages(user: RawUser): Language[] {
  const weight = new Map<string, { w: number; color: string }>();
  const add = (name: string, color: string | null, w: number) => {
    const entry = weight.get(name) ?? { w: 0, color: color ?? FALLBACK_COLOR };
    entry.w += w;
    weight.set(name, entry);
  };
  for (const rc of user.contributionsCollection.commitContributionsByRepository) {
    const commits = rc.contributions.totalCount;
    const langs = rc.repository.languages;
    if (langs.totalSize > 0 && langs.edges.length > 0) {
      for (const edge of langs.edges) add(edge.node.name, edge.node.color, (commits * edge.size) / langs.totalSize);
    } else if (rc.repository.primaryLanguage) {
      add(rc.repository.primaryLanguage.name, rc.repository.primaryLanguage.color, commits);
    }
  }
  const total = [...weight.values()].reduce((sum, v) => sum + v.w, 0);
  if (total <= 0) return [];
  return [...weight.entries()]
    .map(([name, v]) => ({ name, color: v.color, share: (v.w / total) * 100 }))
    .sort((a, b) => b.share - a.share || byName(a.name, b.name))
    .slice(0, TOP_LANGUAGES)
    .map((l) => ({ ...l, share: Math.round(l.share * 10) / 10 }));
}

/** Private repository names never leave the server. */
function topRepos(user: RawUser): Repo[] {
  return user.contributionsCollection.commitContributionsByRepository
    .map(({ repository: r, contributions }): Repo => ({
      name: r.isPrivate ? "Private repository" : r.nameWithOwner,
      commits: contributions.totalCount,
      stars: r.isPrivate ? 0 : r.stargazerCount,
      language: r.primaryLanguage?.name ?? null,
      color: r.primaryLanguage?.color ?? FALLBACK_COLOR,
      private: r.isPrivate,
    }))
    .sort((a, b) => b.commits - a.commits || byName(a.name, b.name))
    .slice(0, TOP_REPOS);
}

function persona(totals: Totals, weekdays: number[], activeDays: number, streak: Streak, busiest: Day | null): Persona {
  const all = weekdays.reduce((a, b) => a + b, 0);
  const weekend = (weekdays[0] ?? 0) + (weekdays[6] ?? 0);
  const p = (id: string, title: string, line: string): Persona => ({ id, title, line });
  if (all === 0) return p("dormant", "Quiet year", "A quiet year. Next year is yours.");
  if (activeDays >= 250) return p("steady", "Steady", "You showed up almost every day.");
  if (totals.reviews >= 20 && totals.reviews > totals.pull_requests) {
    return p("gravity", "Reviewer", "You reviewed more than you opened.");
  }
  if (Math.floor((weekend * 100) / all) >= 35) {
    return p("comet", "Weekend builder", "You did your best work when the week went quiet.");
  }
  if (streak.days >= 30) return p("longburn", "Long streak", "Once you started, you kept going for weeks.");
  if (busiest && busiest.count * 10 >= all && all >= 50) return p("supernova", "Big day", "One day outweighed the rest.");
  return p("explorer", "Explorer", "You moved between projects and kept finding new ground.");
}
