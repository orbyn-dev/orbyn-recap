import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import avatarFn from "../api/avatar.js";
import healthFn from "../api/health.js";
import notFoundFn from "../api/not-found.js";
import recapFn from "../api/recap.js";
import { type Fakes, TOKEN, YEAR, installFakes } from "./fakes.js";

let fakes: Fakes;

beforeEach(() => {
  process.env.GITHUB_TOKEN = TOKEN;
  fakes = installFakes();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GITHUB_TOKEN;
});

const get = (path: string, fn = recapFn) => fn.fetch(new Request(`https://recap.test${path}`));
const recap = (login: string, query = `?year=${YEAR}`) => get(`/api/recap/${login}${query}`);
const body = async (res: Response) => (await res.json()) as Record<string, any>;

describe("recap", () => {
  it("serves a recap with the CDN cache header", async () => {
    const res = await recap("octocat");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
    expect(res.headers.get("content-type")).toContain("application/json");
    const b = await body(res);
    expect(b.login).toBe("octocat");
    expect(b.year).toBe(YEAR);
    expect(b.totals.contributions).toBe(5);
    expect(b.totals.stars_given).toBe(1);
    expect(b.totals.followers).toBe(7);
    expect(b.calendar).toHaveLength(3);
    expect(b.top_repos.map((r: any) => r.name)).toEqual(["Private repository", "octocat/hello-world"]);
    expect(b.languages).toEqual([{ name: "TypeScript", color: "#3178c6", share: 100 }]);
    expect(Object.keys(b).sort()).toEqual(
      ["active_days", "avatar_url", "busiest_day", "calendar", "languages", "login", "longest_streak", "month_active_days", "months", "name", "persona", "previous", "stars_earned", "stars_worked_on", "top_repos", "totals", "weekday_active_days", "weekdays", "year"],
    );
  });

  it("adds last year's contributions over the same dates", async () => {
    const b = await body(await recap("octocat"));
    expect(b.previous).toEqual({ year: YEAR - 1, contributions: 5, through: null });
    const prev = fakes.calls.filter((c) => c.url.endsWith("/graphql")).length;
    expect(prev).toBeGreaterThanOrEqual(3);
  });

  it("counts stars on the person's own public repositories", async () => {
    const b = await body(await recap("octocat"));
    expect(b.stars_earned).toBe(2);
    expect(b.stars_worked_on).toBe(42);
  });

  it("reads the login from the rewritten query as well as the path", async () => {
    const res = await get(`/api/recap?login=octocat&year=${YEAR}`);
    expect(res.status).toBe(200);
    expect((await body(res)).login).toBe("octocat");
  });

  it("masks private repositories", async () => {
    const b = await body(await recap("octocat"));
    const text = JSON.stringify(b);
    expect(text).not.toContain("secret-sauce");
    const hidden = b.top_repos.find((r: any) => r.private);
    expect(hidden).toMatchObject({ name: "Private repository", stars: 0, private: true });
  });

  it("answers 404 for an unknown user, never cached", async () => {
    const res = await recap("ghost");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await body(res)).toEqual({ error: "We couldn't find that GitHub user.", code: "user_not_found" });
  });

  it("answers 404 is_organization for an organization, never cached", async () => {
    const res = await recap("acme");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await body(res)).toEqual({ error: "Enter a user, not an organization.", code: "is_organization" });
  });

  it("rejects an invalid login with code invalid_login, without asking GitHub", async () => {
    for (const login of ["-octocat", "octo--cat", "octocat-", "octo.cat", "x".repeat(40)]) {
      const res = await recap(login);
      expect(res.status, login).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await body(res)).toEqual({ error: "That isn't a valid GitHub username.", code: "invalid_login" });
    }
    expect(fakes.calls).toHaveLength(0);
  });

  it("rejects a bad year with code invalid_year, without asking GitHub", async () => {
    for (const year of ["2007", "9999", "abc", "20.5", "-1"]) {
      const res = await recap("octocat", `?year=${year}`);
      expect(res.status, year).toBe(400);
      const b = await body(res);
      expect(b.code).toBe("invalid_year");
      expect(b.error).toMatch(/^Choose a year \(2008–\d{4}\)\.$/);
    }
    expect(fakes.calls).toHaveLength(0);
  });

  it("defaults to this year", async () => {
    const res = await recap("octocat", "");
    expect(res.status).toBe(200);
    expect((await body(res)).year).toBe(new Date().getUTCFullYear());
  });

  it("maps GitHub failures to 502 and 429, never cached", async () => {
    fakes.failGraphql = 500;
    let res = await recap("octocat");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    fakes.failGraphql = 403;
    res = await recap("octocat");
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 without a token and never calls GitHub", async () => {
    delete process.env.GITHUB_TOKEN;
    const res = await recap("octocat");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await body(res)).error).toBe("This server has no GitHub token.");
    expect(fakes.calls).toHaveLength(0);
  });

  it("sends the token only to GitHub's GraphQL endpoint and never returns it", async () => {
    const res = await recap("octocat");
    expect(JSON.stringify(await body(res))).not.toContain(TOKEN);
    const graphql = fakes.calls.filter((c) => c.url === "https://api.github.com/graphql");
    expect(graphql.length).toBeGreaterThan(0);
    for (const call of fakes.calls) {
      if (call.url === "https://api.github.com/graphql") expect(call.authorization).toBe(`Bearer ${TOKEN}`);
      else expect(call.authorization).toBeNull();
    }
  });

  it("never logs the token or a URL when GitHub fails", async () => {
    fakes.failGraphql = 500;
    await recap("octocat");
    const logged = JSON.stringify([...vi.mocked(console.error).mock.calls, ...vi.mocked(console.warn).mock.calls]);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("api.github.com");
  });

  it("rejects other methods with 405", async () => {
    const res = await recapFn.fetch(new Request(`https://recap.test/api/recap/octocat?year=${YEAR}`, { method: "POST" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("rhythm fields", () => {
  it("counts active days apart from contributions", async () => {
    const b = await body(await recap("rhythm"));
    // Monday has the most contributions, Tuesday the most active days.
    expect(b.weekdays).toEqual([0, 51, 3, 0, 0, 0, 0]);
    expect(b.weekday_active_days).toEqual([0, 2, 3, 0, 0, 0, 0]);
    expect(b.months).toEqual([52, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(b.month_active_days).toEqual([3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(b.busiest_day).toEqual({ date: "2024-01-01", count: 50, weekday: 1 });
  });

  it("is all zeros for a quiet year", async () => {
    const b = await body(await recap("quiet"));
    expect(b.weekday_active_days).toEqual(new Array(7).fill(0));
    expect(b.month_active_days).toEqual(new Array(12).fill(0));
    expect(b.persona.id).toBe("dormant");
    expect(b.busiest_day).toBeNull();
    expect(b.longest_streak).toEqual({ days: 0, start: null, end: null });
  });

  it.each(["rhythm", "octocat"])("sums to the calendar's active days for %s", async (login) => {
    const b = await body(await recap(login));
    const active = b.calendar.filter((d: any) => d.count > 0).length;
    expect(active).toBeGreaterThan(0);
    const sum = (v: number[]) => v.reduce((a, c) => a + c, 0);
    expect(sum(b.weekday_active_days)).toBe(active);
    expect(sum(b.month_active_days)).toBe(active);
    expect(b.active_days).toBe(active);
  });
});

describe("routes", () => {
  it("answers unknown /api paths with a JSON 404", async () => {
    for (const method of ["GET", "POST"]) {
      const res = await notFoundFn.fetch(new Request("https://recap.test/api/nope", { method }));
      expect(res.status).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await body(res)).toEqual({ error: "Not found." });
    }
  });

  it("answers a recap or avatar request with no login with the same JSON 404", async () => {
    for (const [fn, path] of [
      [recapFn, "/api/recap"],
      [recapFn, "/api/recap/"],
      [avatarFn, "/api/avatar"],
    ] as const) {
      const res = await get(path, fn);
      expect(res.status, path).toBe(404);
      expect(await body(res)).toEqual({ error: "Not found." });
    }
  });

  it("reports health, with and without a token", async () => {
    let res = await get("/api/health", healthFn);
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ ok: true, github: true, year: new Date().getUTCFullYear() });
    delete process.env.GITHUB_TOKEN;
    res = await get("/api/health", healthFn);
    expect((await body(res)).github).toBe(false);
  });
});
