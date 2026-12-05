import { vi } from "vitest";

export const TOKEN = "test-token-not-real";
export const YEAR = 2024;
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

export interface Call {
  url: string;
  authorization: string | null;
}

export interface Fakes {
  calls: Call[];
  /** HTTP status the GraphQL endpoint answers with; 0 answers normally. */
  failGraphql: number;
  /** Once set, GitHub knows no user. */
  vanished: boolean;
  /** Every search text GitHub was asked for. */
  searches: string[];
  /** What GitHub's user search returns for a text. */
  searchNodes: (q: string) => unknown[];
  /** Overrides what the avatar entry point answers for a login. */
  avatar: Record<string, () => Response>;
}

const CANONICAL: Record<string, string> = { octocat: "Octocat" };

const day = (date: string, contributionCount: number, weekday: number) => ({ date, contributionCount, weekday });

const CALENDARS: Record<string, { total: number; days: ReturnType<typeof day>[] }> = {
  // Monday has the most contributions, Tuesday the most active days.
  rhythm: {
    total: 53,
    days: [
      day("2024-01-01", 50, 1),
      day("2024-01-02", 1, 2),
      day("2024-01-03", 0, 3),
      day("2024-01-09", 1, 2),
      day("2024-02-05", 1, 1),
      day("2024-02-06", 1, 2),
      day("2024-03-03", 0, 0),
    ],
  },
  quiet: { total: 0, days: [day("2024-01-01", 0, 1)] },
};
const DEFAULT_CALENDAR = {
  total: 5,
  days: [day("2024-01-01", 2, 1), day("2024-01-02", 3, 2), day("2024-01-03", 0, 3)],
};

function repo(name: string, isPrivate: boolean, stars: number) {
  return {
    contributions: { totalCount: 4 },
    repository: {
      nameWithOwner: name,
      stargazerCount: stars,
      isPrivate,
      primaryLanguage: { name: "TypeScript", color: "#3178c6" },
      languages: { totalSize: 100, edges: [{ size: 100, node: { name: "TypeScript", color: "#3178c6" } }] },
    },
  };
}

function recapBody(login: string) {
  const cal = CALENDARS[login] ?? DEFAULT_CALENDAR;
  return {
    data: {
      user: {
        login,
        name: "The Octocat",
        avatarUrl: "https://example.test/octocat.png",
        followers: { totalCount: 7 },
        contributionsCollection: {
          totalCommitContributions: 4,
          totalIssueContributions: 1,
          totalPullRequestContributions: 0,
          totalPullRequestReviewContributions: 0,
          restrictedContributionsCount: 0,
          totalRepositoriesWithContributedCommits: 2,
          contributionCalendar: { totalContributions: cal.total, weeks: [{ contributionDays: cal.days }] },
          commitContributionsByRepository: [repo("octocat/hello-world", false, 12), repo("octocat/secret-sauce", true, 99)],
        },
      },
    },
  };
}

const starsBody = {
  data: {
    user: {
      starredRepositories: {
        edges: [{ starredAt: "2024-03-01T00:00:00Z" }, { starredAt: "2023-03-01T00:00:00Z" }],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  },
};

/** Two own public repositories with 2 and 0 stars, and one they collaborate on with 40. */
const earnedBody = {
  data: { user: { own: { nodes: [{ stargazerCount: 2 }, { stargazerCount: 0 }] }, workedOn: { nodes: [{ stargazerCount: 40 }, { stargazerCount: 2 }, { stargazerCount: 0 }] } } },
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const image = (type: string, body: BodyInit = PNG as BodyInit) => new Response(body, { headers: { "content-type": type } });

/** Replaces the global `fetch` with a fake GitHub (GraphQL) and a fake github.com avatar host with its CDN. */
export function installFakes(): Fakes {
  const fakes: Fakes = {
    calls: [],
    failGraphql: 0,
    vanished: false,
    avatar: {},
    searches: [],
    searchNodes: () => [],
  };

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    fakes.calls.push({ url: url.toString(), authorization: headers.get("authorization") });

    if (url.origin === "https://api.github.com" && url.pathname === "/graphql") {
      const body = JSON.parse(String(init?.body)) as { query: string; variables: { login: string; q: string } };
      const isRecap = body.query.includes("contributionsCollection");
      if (headers.get("authorization") !== `Bearer ${TOKEN}`) return new Response(null, { status: 401 });
      if (fakes.failGraphql) return new Response(null, { status: fakes.failGraphql });
      if (body.query.includes("search(")) {
        const q = body.variables.q;
        fakes.searches.push(q);
        return jsonResponse({ data: { search: { nodes: fakes.searchNodes(q) } } });
      }
      const login = body.variables.login;
      if (body.query.includes("repositoryOwner")) {
        if (login === "ghost" || fakes.vanished) return jsonResponse({ data: { repositoryOwner: null } });
        if (login === "acme") return jsonResponse({ data: { repositoryOwner: { __typename: "Organization", login: "acme" } } });
        return jsonResponse({
          data: { repositoryOwner: { __typename: "User", login: CANONICAL[login.toLowerCase()] ?? login, name: login === "nameless" ? null : "The Octocat", createdAt: "2011-01-25T18:44:36Z" } },
        });
      }
      // GitHub answers a user lookup for an organization with a NOT_FOUND error.
      if (login === "acme") {
        return jsonResponse({ data: { user: null }, errors: [{ type: "NOT_FOUND", message: "Could not resolve to a User with the login of 'acme'." }] });
      }
      if (login === "ghost" || fakes.vanished) return jsonResponse({ data: { user: null } });
      if (body.query.includes("workedOn:")) return jsonResponse(earnedBody);
      return jsonResponse(isRecap ? recapBody(body.variables.login) : starsBody);
    }

    if (url.origin === "https://github.com" && url.pathname.endsWith(".png")) {
      const login = url.pathname.slice(1, -".png".length);
      const custom = fakes.avatar[login];
      if (custom) return custom();
      if (login === "ghost") return new Response(null, { status: 404 });
      if (login === "boom") return new Response(null, { status: 500 });
      if (login === "loop") return new Response(null, { status: 302, headers: { location: "/hop/1" } });
      // Like GitHub: the entry point redirects to the CDN, keeping the size.
      return new Response(null, {
        status: 302,
        headers: { location: `https://avatars.githubusercontent.com/u/1?size=${url.searchParams.get("size")}` },
      });
    }
    if (url.origin === "https://avatars.githubusercontent.com") return image("image/png");
    if (url.origin === "https://github.com" && url.pathname.startsWith("/hop/")) {
      const n = Number(url.pathname.slice("/hop/".length));
      return new Response(null, { status: 302, headers: { location: `/hop/${n + 1}` } });
    }
    return new Response(null, { status: 599 });
  });
  return fakes;
}

export { image, jsonResponse };
