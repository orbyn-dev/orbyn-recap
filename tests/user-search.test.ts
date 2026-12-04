import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import recapFn from "../api/recap.js";
import searchFn from "../api/search.js";
import userFn from "../api/user.js";
import { type Fakes, TOKEN, installFakes } from "./fakes.js";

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

const call = (fn: { fetch: (r: Request) => Response | Promise<Response> }, path: string) =>
  fn.fetch(new Request(`https://recap.test${path}`));
const user = (login: string) => call(userFn, `/api/user/${login}`);
const search = (q: string) => call(searchFn, `/api/search?q=${encodeURIComponent(q)}`);
const body = async (res: Response) => (await res.json()) as Record<string, any>;

describe("GET /api/user/{login}", () => {
  it("returns the person with GitHub's casing and the year they joined", async () => {
    const res = await user("octocat");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(await body(res)).toEqual({ login: "Octocat", name: "The Octocat", created_year: 2011 });
  });

  it("finds a person typed in another case, and keeps a missing name as null", async () => {
    expect((await body(await user("OCTOCAT"))).login).toBe("Octocat");
    expect(await body(await user("nameless"))).toMatchObject({ login: "nameless", name: null });
  });

  it("answers 404 user_not_found for an unknown name, never cached", async () => {
    const res = await user("ghost");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await body(res)).toEqual({ error: "We couldn't find that GitHub user.", code: "user_not_found" });
  });

  it("answers 404 is_organization for an organization, never cached", async () => {
    const res = await user("acme");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await body(res)).toEqual({ error: "That's an organization. Use a person's username.", code: "is_organization" });
  });

  it("answers 400 invalid_login without asking GitHub", async () => {
    for (const login of ["-a", "a--b", "a.b", "x".repeat(40)]) {
      const res = await user(login);
      expect(res.status, login).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect((await body(res)).code).toBe("invalid_login");
    }
    expect(fakes.calls).toHaveLength(0);
  });

  it("answers 503 with no token, and 502 or 429 when GitHub fails, all uncached", async () => {
    fakes.failGraphql = 500;
    let res = await user("octocat");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    fakes.failGraphql = 403;
    expect((await user("octocat")).status).toBe(429);
    delete process.env.GITHUB_TOKEN;
    fakes.calls.length = 0;
    res = await user("octocat");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fakes.calls).toHaveLength(0);
  });

  it("answers a missing login with the JSON 404", async () => {
    const res = await call(userFn, "/api/user");
    expect(res.status).toBe(404);
    expect(await body(res)).toEqual({ error: "Not found." });
  });

  it("reads the login from the rewritten query", async () => {
    expect((await call(userFn, "/api/user?login=octocat")).status).toBe(200);
  });
});

describe("recap uses the same codes", () => {
  it("answers user_not_found and is_organization", async () => {
    expect((await body(await call(recapFn, "/api/recap/ghost?year=2024"))).code).toBe("user_not_found");
    expect((await body(await call(recapFn, "/api/recap/acme?year=2024"))).code).toBe("is_organization");
  });
});

describe("GET /api/search", () => {
  const person = (login: string, name: string | null) => ({ __typename: "User", login, name });
  const org = (login: string) => ({ __typename: "Organization", login });

  it("returns people only, with the CDN cache header", async () => {
    fakes.searchNodes = () => [person("octocat", "The Octocat"), org("octo-org"), person("octokit", null)];
    const res = await search("octo");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=3600");
    expect(await body(res)).toEqual({
      results: [
        { login: "octocat", name: "The Octocat" },
        { login: "octokit", name: null },
      ],
    });
  });

  it("returns at most 6 people", async () => {
    fakes.searchNodes = () => Array.from({ length: 8 }, (_, i) => person(`user${i}`, `User ${i}`));
    const b = await body(await search("user"));
    expect(b.results).toHaveLength(6);
    expect(b.results.map((r: any) => r.login)).toEqual(["user0", "user1", "user2", "user3", "user4", "user5"]);
  });

  it("sends the text to GitHub with the token", async () => {
    await search("octo");
    expect(fakes.searches).toEqual(["octo"]);
    expect(fakes.calls.map((c) => c.authorization)).toEqual([`Bearer ${TOKEN}`]);
  });

  it("returns an empty list when nobody matches", async () => {
    expect(await body(await search("nobody-here"))).toEqual({ results: [] });
  });

  it("trims the text and accepts 2 through 64 characters", async () => {
    expect((await search("  ab  ")).status).toBe(200);
    expect(fakes.searches).toEqual(["ab"]);
    expect((await search("a".repeat(64))).status).toBe(200);
  });

  it("answers 400 invalid_query for short, long or missing text, never cached", async () => {
    const missing = await call(searchFn, "/api/search");
    for (const res of [await search("a"), await search("   a  "), await search(""), await search("a".repeat(65)), missing]) {
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect((await body(res)).code).toBe("invalid_query");
    }
    expect(fakes.calls).toHaveLength(0);
  });

  it("answers 503 with no token, uncached, without calling GitHub", async () => {
    delete process.env.GITHUB_TOKEN;
    const res = await search("octo");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fakes.calls).toHaveLength(0);
  });

  it("answers 502 when GitHub fails, uncached", async () => {
    fakes.failGraphql = 500;
    const res = await search("octo");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
