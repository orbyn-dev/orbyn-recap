export interface Day {
  date: string;
  count: number;
  weekday: number;
}

export interface Recap {
  login: string;
  name: string | null;
  avatar_url: string;
  year: number;
  totals: {
    contributions: number;
    commits: number;
    pull_requests: number;
    issues: number;
    reviews: number;
    private_contributions: number;
    repositories: number;
    stars_given: number;
    followers: number;
  };
  calendar: Day[];
  weekdays: number[];
  months: number[];
  active_days: number;
  busiest_day: Day | null;
  longest_streak: { days: number; start: string | null; end: string | null };
  languages: { name: string; color: string; share: number }[];
  top_repos: {
    name: string;
    commits: number;
    stars: number;
    language: string | null;
    color: string;
    private: boolean;
  }[];
  persona: { id: string; title: string; line: string };
}

export class RecapError extends Error {}

export async function loadRecap(login: string | null, year: number | null, signal?: AbortSignal): Promise<Recap> {
  const params = year ? `?year=${year}` : "";
  const url = login ? `/api/recap/${encodeURIComponent(login)}${params}` : `/api/demo${params}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new RecapError("We couldn't reach the server. Check your connection.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new RecapError(body?.error ?? "Something went wrong. Try again.");
  return body as Recap;
}

export async function serverYear(): Promise<number> {
  try {
    const res = await fetch("/api/health");
    const body = await res.json();
    return typeof body.year === "number" ? body.year : new Date().getFullYear();
  } catch {
    return new Date().getFullYear();
  }
}
