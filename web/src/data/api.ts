// data/ owns the JSON contract with the server and the client's error copy: what a recap is and how it is fetched.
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
  /** Last year's contributions over the same dates (the whole year, or up to "MM-DD"). Null when unknown. */
  previous?: { year: number; contributions: number; through: string | null } | null;
  /** Stars on the person's own public repositories, all time. Null when unknown. */
  stars_earned?: number | null;
  /** Stars on every public repository they own, belong to through an organization, or collaborate on. Null when unknown. */
  stars_worked_on?: number | null;
  /** Public GitHub profile achievements, if any. */
  achievements?: { slug: string; name: string; tier: number }[];
}

export type ErrorKind = "not-found" | "organization" | "rate-limited" | "no-token" | "invalid" | "network" | "other";

/** What the person sees for each failure. The server's own wording is only a fallback. */
export const ERROR_COPY: Record<Exclude<ErrorKind, "other">, string> = {
  "not-found": "We couldn't find that GitHub user.",
  organization: "Enter a user, not an organization.",
  "rate-limited": "GitHub rate limited. Try again shortly.",
  "no-token": "Server can't reach GitHub right now.",
  invalid: "Enter a valid GitHub username.",
  network: "Server unreachable. Check your connection.",
};

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** GitHub's username rules: letters, numbers and single hyphens, at most 39 characters. */
export const isLogin = (s: string) => LOGIN.test(s);

/** The name typed in a username field: trimmed, without a leading @. The one reading every form uses. */
export const nameOf = (input: HTMLInputElement): string => input.value.trim().replace(/^@/, "");

export class RecapError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const KIND_BY_STATUS: Record<number, ErrorKind> = {
  400: "invalid",
  404: "not-found",
  429: "rate-limited",
  503: "no-token",
};

export async function loadRecap(login: string, year: number | null, signal?: AbortSignal): Promise<Recap> {
  const params = year ? `?year=${year}` : "";
  const url = `/api/recap/${encodeURIComponent(login)}${params}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new RecapError("network", ERROR_COPY.network);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const kind: ErrorKind = body?.code === "is_organization" ? "organization" : (KIND_BY_STATUS[res.status] ?? "other");
    // A 400 can be a bad name or a year the server does not offer: its own words say which.
    const own = kind === "other" || kind === "invalid";
    throw new RecapError(kind, own ? (body?.error ?? (kind === "invalid" ? ERROR_COPY.invalid : "Something went wrong.")) : ERROR_COPY[kind]);
  }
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
