import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "../lib/handlers/page.js";
import { robots, sitemap } from "../lib/handlers/site.js";
import { SITE_URL, headTags, homeMeta, personMeta } from "../lib/seo.js";
import type { Recap } from "../lib/recap.js";
import { type Fakes, TOKEN, YEAR, installFakes } from "./fakes.js";

const TEMPLATE =
  '<!doctype html><html lang="en"><head><!--seo--><title>Home</title><!--/seo--></head><body><main id="app"><!--pre--><h1>Home</h1><!--/pre--></main><script type="module" src="/app.js"></script></body></html>';
const templateFetch = (async () => new Response(TEMPLATE, { status: 200 })) as unknown as typeof fetch;

let fakes: Fakes;
beforeEach(() => {
  process.env.GITHUB_TOKEN = TOKEN;
  process.env.VERCEL_ENV = "production";
  fakes = installFakes();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GITHUB_TOKEN;
  delete process.env.VERCEL_ENV;
});

const get = (path: string) => page(new Request(`https://recap.test${path}`), templateFetch);
const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const robotsOf = (html: string) => /<meta name="robots" content="([^"]+)"/.exec(html)?.[1];
const canonicalOf = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];

describe("pages", () => {
  it("serves the home page with this year in its title, whatever the query", async () => {
    const now = new Date().getUTCFullYear();
    for (const path of ["/", "/?compare", "/?year=nonsense"]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      const html = await res.text();
      expect(head(html), path).toContain(`<title>GitHub Wrapped ${now}: your GitHub year in review · Orbyn Recap</title>`);
      expect(canonicalOf(html), path).toBe(`${SITE_URL}/`);
      expect(robotsOf(html), path).toBe("index, follow");
      expect(html, path).toContain(`<h1>GitHub Wrapped ${now}: your year on GitHub, one day at a time</h1>`);
    }
    expect((await get("/")).headers.get("cache-control")).toContain("s-maxage=3600");
  });

  it("gives a person's year its own title, description, canonical and first text", async () => {
    const res = await get(`/octocat?year=${YEAR}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");
    const html = await res.text();
    expect(head(html)).toMatch(/<title>[^<]*@octocat[^<]*: GitHub Wrapped 2024 · Orbyn Recap<\/title>/);
    expect(head(html)).toContain("5 contributions in 2024");
    expect(robotsOf(html)).toBe("index, follow");
    expect(canonicalOf(html)).toBe(`${SITE_URL}/octocat?year=${YEAR}`);
    expect(html).toContain(`<meta property="og:url" content="${SITE_URL}/octocat?year=${YEAR}" />`);
    expect(html).toContain("made 5 contributions in 2024");
    // The app still loads for people: the template's script is untouched.
    expect(html).toContain('<script type="module" src="/app.js"></script>');
    // Only one title, and no private repository name anywhere.
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).not.toMatch(/secret|private-repo/i);
  });

  it("keeps the game flag out of the canonical", async () => {
    const html = await (await get(`/octocat?year=${YEAR}&guess`)).text();
    expect(canonicalOf(html)).toBe(`${SITE_URL}/octocat?year=${YEAR}`);
  });

  it("answers 404 for a person GitHub doesn't know", async () => {
    fakes.vanished = true;
    const res = await get(`/nobody-here?year=${YEAR}`);
    expect(res.status).toBe(404);
    expect(robotsOf(await res.text())).toBe("noindex, follow");
  });

  it("answers 404 for paths that are not pages, and for impossible years", async () => {
    for (const path of ["/some/made/up/path", "/octocat/extra", "/-bad-", "/octocat?year=1999", "/compare/a"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(robotsOf(await res.text()), path).toBe("noindex, follow");
    }
  });

  it("serves comparisons and card pages but keeps them out of the index", async () => {
    const pair = await get(`/compare/octocat/hubot?year=${YEAR}`);
    expect(pair.status).toBe(200);
    expect(robotsOf(await pair.text())).toBe("noindex, follow");
    const card = await get(`/octocat/card?year=${YEAR}`);
    expect(card.status).toBe(200);
    const html = await card.text();
    expect(robotsOf(html)).toBe("noindex, follow");
    expect(canonicalOf(html)).toBe(`${SITE_URL}/octocat?year=${YEAR}`);
  });

  it("keeps preview deployments out of the index", async () => {
    delete process.env.VERCEL_ENV;
    expect(robotsOf(await (await get(`/octocat?year=${YEAR}`)).text())).toBe("noindex, nofollow");
    expect(await robots().text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("never uses someone else's page as the template", async () => {
    // A protected preview answers the template request with a login page: the bare template is used instead.
    const loginWall = (async () => new Response("<html><head><title>Login</title></head><body>Sign in</body></html>", { status: 200 })) as unknown as typeof fetch;
    vi.resetModules();
    const fresh = await import("../lib/handlers/page.js");
    const html = await (await fresh.page(new Request(`https://recap.test/octocat?year=${YEAR}`), loginWall)).text();
    expect(html).not.toContain("Sign in");
    expect(html).toContain("<!--seo-->");
  });

  it("still serves the app when GitHub fails, uncached and unindexed", async () => {
    fakes.failGraphql = 502;
    const res = await get(`/octocat?year=${YEAR}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(robotsOf(await res.text())).toBe("noindex, follow");
  });
});

describe("robots and sitemap", () => {
  it("lets crawlers in and points them at the sitemap", async () => {
    expect(await robots().text()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  });

  it("lists only the indexable static pages", async () => {
    const xml = await sitemap().text();
    expect(xml.match(/<loc>[^<]+<\/loc>/g)).toEqual([`<loc>${SITE_URL}/</loc>`, `<loc>${SITE_URL}/about</loc>`, `<loc>${SITE_URL}/stats</loc>`]);
  });
});

describe("head tags", () => {
  it("keep titles and descriptions to what search results show", () => {
    const m = homeMeta(2026);
    expect(m.title.length).toBeLessThanOrEqual(65);
    expect(m.description.length).toBeLessThanOrEqual(160);
  });

  it("escapes what people put in their GitHub names", () => {
    const r = {
      login: "octo",
      name: '<script>alert("x")</script>',
      year: 2026,
      totals: { contributions: 3 },
      weekdays: [0, 3, 0, 0, 0, 0, 0],
      months: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      longest_streak: { days: 1, start: null, end: null },
      languages: [],
    } as unknown as Recap;
    const tags = headTags(personMeta(r, 2026));
    expect(tags).not.toContain("<script>");
    expect(tags).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});
