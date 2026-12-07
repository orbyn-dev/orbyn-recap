/** GitHub GraphQL client. The token is read by the caller and only ever sent here. */

import type { Achievement } from "./recap.js";

export const ENDPOINT = "https://api.github.com/graphql";
const TIMEOUT_MS = 20_000;
/** Star history pages read at most (100 stars each). */
const MAX_STAR_PAGES = 10;

export type FetchKind = "not_found" | "rate_limited" | "upstream";

/** A failure with a safe message: no URL, no token, no response body. */
export class FetchError extends Error {
  constructor(
    readonly kind: FetchKind,
    message: string,
  ) {
    super(message);
  }
}

export interface RawLanguage {
  name: string;
  color: string | null;
}
export interface RawRepo {
  nameWithOwner: string;
  stargazerCount: number;
  isPrivate: boolean;
  primaryLanguage: RawLanguage | null;
  languages: { totalSize: number; edges: { size: number; node: RawLanguage }[] };
}
export interface RawDay {
  date: string;
  contributionCount: number;
  weekday: number;
}
export interface RawUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  followers: { totalCount: number };
  contributionsCollection: {
    totalCommitContributions: number;
    totalIssueContributions: number;
    totalPullRequestContributions: number;
    totalPullRequestReviewContributions: number;
    restrictedContributionsCount: number;
    totalRepositoriesWithContributedCommits: number;
    contributionCalendar: { totalContributions: number; weeks: { contributionDays: RawDay[] }[] };
    commitContributionsByRepository: { repository: RawRepo; contributions: { totalCount: number } }[];
  };
}

const RECAP_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login name avatarUrl
    followers { totalCount }
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions totalIssueContributions
      totalPullRequestContributions totalPullRequestReviewContributions
      restrictedContributionsCount totalRepositoriesWithContributedCommits
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount weekday } }
      }
      commitContributionsByRepository(maxRepositories: 25) {
        contributions { totalCount }
        repository {
          nameWithOwner stargazerCount isPrivate
          primaryLanguage { name color }
          languages(first: 6, orderBy: {field: SIZE, direction: DESC}) {
            totalSize
            edges { size node { name color } }
          }
        }
      }
    }
  }
}`;

const PREVIOUS_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { totalContributions }
    }
  }
}`;

const STARS_QUERY = `
query($login: String!, $after: String) {
  user(login: $login) {
    starredRepositories(first: 100, after: $after, orderBy: {field: STARRED_AT, direction: DESC}) {
      edges { starredAt }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

interface Envelope<T> {
  data?: T | null;
  errors?: { type?: string; message: string }[];
}

async function query<T>(token: string, q: string, variables: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "orbyn-recap",
      },
      body: JSON.stringify({ query: q, variables }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // Never pass the original error on: it can carry the URL.
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new FetchError("upstream", timedOut ? "request timed out" : "request failed");
  }
  if (res.status === 403 || res.status === 429) throw new FetchError("rate_limited", "GitHub rate limit reached");
  if (!res.ok) throw new FetchError("upstream", `status ${res.status}`);

  let envelope: Envelope<T>;
  try {
    envelope = (await res.json()) as Envelope<T>;
  } catch {
    throw new FetchError("upstream", "bad response");
  }
  if (envelope.errors?.length) {
    if (envelope.errors.some((e) => e.type === "NOT_FOUND")) throw new FetchError("not_found", "user not found");
    if (envelope.errors.some((e) => e.type === "RATE_LIMITED")) throw new FetchError("rate_limited", "GitHub rate limit reached");
    throw new FetchError("upstream", envelope.errors[0]?.message ?? "GraphQL error");
  }
  if (!envelope.data) throw new FetchError("upstream", "empty response");
  return envelope.data;
}

const OWNER_QUERY = `
query($login: String!) {
  repositoryOwner(login: $login) {
    __typename login
    ... on User { name createdAt }
  }
}`;

/** What a login names on GitHub: a person, an organization, or nothing. */
export type Owner =
  | { kind: "user"; login: string; name: string | null; createdYear: number }
  | { kind: "organization" }
  | { kind: "none" };

interface OwnerData {
  repositoryOwner: { __typename: string; login: string; name?: string | null; createdAt?: string } | null;
}

/** One cheap lookup that tells a person from an organization and from a name nobody has. */
export async function lookupOwner(token: string, login: string): Promise<Owner> {
  let data: OwnerData;
  try {
    data = await query<OwnerData>(token, OWNER_QUERY, { login });
  } catch (e) {
    // GraphQL reports an unknown owner as NOT_FOUND on some paths.
    if (e instanceof FetchError && e.kind === "not_found") return { kind: "none" };
    throw e;
  }
  const owner = data.repositoryOwner;
  if (!owner) return { kind: "none" };
  if (owner.__typename !== "User") return { kind: "organization" };
  const createdYear = Number((owner.createdAt ?? "").slice(0, 4));
  if (!Number.isInteger(createdYear)) throw new FetchError("upstream", "bad response");
  return { kind: "user", login: owner.login, name: owner.name ?? null, createdYear };
}

const SEARCH_QUERY = `
query($q: String!) {
  search(query: $q, type: USER, first: 8) {
    nodes { __typename ... on User { login name } }
  }
}`;

export interface Person {
  login: string;
  name: string | null;
}

const MAX_PEOPLE = 6;

/** People matching a search, newest GitHub ranking kept. Organizations are dropped; at most 6 come back. */
export async function searchPeople(token: string, q: string): Promise<Person[]> {
  const data = await query<{ search: { nodes: ({ __typename: string; login?: string; name?: string | null } | null)[] } }>(
    token,
    SEARCH_QUERY,
    { q },
  );
  const people: Person[] = [];
  for (const node of data.search.nodes) {
    if (node?.__typename === "User" && node.login) people.push({ login: node.login, name: node.name ?? null });
  }
  return people.slice(0, MAX_PEOPLE);
}

export async function userYear(token: string, login: string, year: number): Promise<RawUser> {
  const data = await query<{ user: RawUser | null }>(token, RECAP_QUERY, {
    login,
    from: `${year}-01-01T00:00:00Z`,
    to: `${year}-12-31T23:59:59Z`,
  });
  if (!data.user) throw new FetchError("not_found", "user not found");
  return data.user;
}

/** Total contributions between two dates (ISO), for the year-on-year line. */
export async function contributionsBetween(token: string, login: string, from: string, to: string): Promise<number> {
  const data = await query<{ user: { contributionsCollection: { contributionCalendar: { totalContributions: number } } } | null }>(token, PREVIOUS_QUERY, { login, from, to });
  if (!data.user) throw new FetchError("not_found", "user not found");
  return data.user.contributionsCollection.contributionCalendar.totalContributions;
}

// ---- Stars on public repositories: the person's own, and every one they can push to ----
// All-time counts only: GitHub hides when each star was given on other people's repositories, so a
// "stars this year" figure cannot be read. Never forks, never private repositories.

const PUBLIC_BY_STARS = `isFork: false, privacy: PUBLIC, orderBy: {field: STARGAZERS, direction: DESC}`;
const STARS_EARNED_QUERY = `
query($login: String!) {
  user(login: $login) {
    own: repositories(first: 100, ownerAffiliations: OWNER, ${PUBLIC_BY_STARS}) { nodes { stargazerCount } }
    workedOn: repositories(first: 100, ownerAffiliations: [OWNER, ORGANIZATION_MEMBER, COLLABORATOR], ${PUBLIC_BY_STARS}) { nodes { stargazerCount } }
  }
}`;

export interface StarsEarned {
  /** Stars on the person's own repositories. */
  own: number;
  /** Stars on every repository they own, belong to through an organization, or collaborate on. */
  workedOn: number;
}

type StarNodes = { nodes: { stargazerCount: number }[] };

/** Star counts over the 100 most-starred repositories in each set, which hold nearly all of the stars. */
export async function starsEarned(token: string, login: string): Promise<StarsEarned> {
  const data = await query<{ user: { own: StarNodes; workedOn: StarNodes } | null }>(token, STARS_EARNED_QUERY, { login });
  if (!data.user) throw new FetchError("not_found", "user not found");
  const sum = (s: StarNodes) => s.nodes.reduce((a, r) => a + r.stargazerCount, 0);
  return { own: sum(data.user.own), workedOn: sum(data.user.workedOn) };
}

interface StarsData {
  user: {
    starredRepositories: {
      edges: { starredAt: string }[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  } | null;
}

/** Counts stars the user gave during `year`, reading newest first. */
export async function starsGiven(token: string, login: string, year: number): Promise<number> {
  const prefix = String(year);
  let after: string | null = null;
  let count = 0;
  for (let page = 0; page < MAX_STAR_PAGES; page++) {
    const data: StarsData = await query<StarsData>(token, STARS_QUERY, { login, after });
    if (!data.user) throw new FetchError("not_found", "user not found");
    const { edges, pageInfo } = data.user.starredRepositories;
    for (const edge of edges) {
      // RFC 3339 timestamps compare by year prefix.
      const at = edge.starredAt.slice(0, 4);
      if (at === prefix) count++;
      else if (at < prefix) return count;
    }
    if (!pageInfo.hasNextPage) break;
    after = pageInfo.endCursor;
  }
  return count;
}

// ---- Public GitHub achievements (HTML profile tab; never sends a token) ----

const ACHIEVEMENTS_TIMEOUT_MS = 4_000;
const ACHIEVEMENT_SLUG = /^[a-z0-9-]+$/;
const ACHIEVEMENT_PARAM = /[?&](?:amp;)?achievement=([^&"'<>\s]+)/i;
const ACHIEVEMENT_ALT = /\balt=(?:"Achievement:([^"]+)"|'Achievement:([^']+)')/i;
const ACHIEVEMENT_TIER = /achievement-tier-label[^>]*>\s*x([2-9]\d*)/i;
const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&apos;": "'",
  "&#39;": "'",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

function decodeEntities(s: string): string {
  return s.replace(/&(?:amp|apos|#39|quot|lt|gt);/g, (m) => HTML_ENTITIES[m] ?? m);
}

/** Parses public `https://github.com/<login>?tab=achievements` HTML in linear time without ReDoS. */
export function parseAchievements(html: string): Achievement[] {
  if (!html) return [];
  const lower = html.toLowerCase();
  const seen = new Map<string, Achievement>();
  let pos = 0;

  while (pos < lower.length) {
    const start = lower.indexOf("<a", pos);
    if (start === -1) break;
    const ch = lower[start + 2];
    if (ch !== " " && ch !== "\t" && ch !== "\n" && ch !== "\r" && ch !== ">") {
      pos = start + 2;
      continue;
    }
    const close = lower.indexOf("</a>", start + 2);
    if (close === -1) break;
    const chunk = html.slice(start, close + 4);
    pos = close + 4;

    const slugMatch = ACHIEVEMENT_PARAM.exec(chunk);
    if (!slugMatch) continue;
    const slug = slugMatch[1]!;
    if (!ACHIEVEMENT_SLUG.test(slug)) continue;

    const altMatch = ACHIEVEMENT_ALT.exec(chunk);
    if (!altMatch) continue;
    const name = decodeEntities(altMatch[1] ?? altMatch[2] ?? "").trim().slice(0, 60);
    if (!name) continue;

    const tierMatch = ACHIEVEMENT_TIER.exec(chunk);
    const tier = tierMatch ? Number.parseInt(tierMatch[1]!, 10) : 1;

    const prev = seen.get(slug);
    if (prev) {
      if (tier > prev.tier) prev.tier = tier;
    } else {
      seen.set(slug, { slug, name, tier });
    }
  }

  return [...seen.values()];
}

/** Fetches public achievements for a GitHub user. Never sends GITHUB_TOKEN; never throws. */
export async function fetchAchievements(login: string): Promise<Achievement[]> {
  try {
    const res = await fetch(`https://github.com/${encodeURIComponent(login)}?tab=achievements`, {
      headers: { "user-agent": "orbyn-recap", accept: "text/html" },
      signal: AbortSignal.timeout(ACHIEVEMENTS_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const html = await res.text();
    return parseAchievements(html);
  } catch {
    return [];
  }
}
