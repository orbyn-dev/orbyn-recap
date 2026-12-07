import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAchievements, parseAchievements } from "../lib/github.js";
import { loadRecap } from "../lib/recap.js";
import { TOKEN, YEAR, installFakes } from "./fakes.js";

const SAMPLE_HTML = `
<div class="d-none d-md-flex">
  <a class="position-relative" href="/octocat?achievement=pull-shark&amp;tab=achievements">
    <img src="https://github.githubassets.com/assets/pull-shark.png" alt="Achievement: Pull Shark" class="achievement-badge-card" />
    <span class="Label achievement-tier-label achievement-tier-label--silver">x2</span>
  </a>
  <a class="position-relative" href="/octocat?tab=achievements&amp;achievement=starstruck">
    <img src="https://github.githubassets.com/assets/starstruck.png" alt="Achievement: Starstruck" class="achievement-badge-card" />
    <span class="Label achievement-tier-label achievement-tier-label--gold">x3</span>
  </a>
  <a class="position-relative" href="/octocat?achievement=quickdraw&amp;tab=achievements">
    <img src="https://github.githubassets.com/assets/quickdraw.png" alt="Achievement: Quickdraw" class="achievement-badge-card" />
  </a>
  <a class="position-relative" href="/octocat?achievement=pair-extraordinaire&amp;tab=achievements">
    <img src="https://github.githubassets.com/assets/pair.png" alt="Achievement: Pair Extraordinaire" class="achievement-badge-card" />
    <span class="Label achievement-tier-label achievement-tier-label--bronze">x4</span>
  </a>
</div>
<div class="d-md-none">
  <a class="position-relative" href="/octocat?achievement=pull-shark&amp;tab=achievements">
    <img src="https://github.githubassets.com/assets/pull-shark.png" alt="Achievement: Pull Shark" class="achievement-badge-card" />
    <span class="Label achievement-tier-label achievement-tier-label--gold">x3</span>
  </a>
  <a class="position-relative" href="/octocat?achievement=starstruck&amp;tab=achievements">
    <img src="https://github.githubassets.com/assets/starstruck.png" alt="Achievement: Starstruck" class="achievement-badge-card" />
  </a>
</div>
`;

describe("parseAchievements", () => {
  it("parses desktop and mobile blocks, deduplicates keeping highest tier and first-seen order", () => {
    expect(parseAchievements(SAMPLE_HTML)).toEqual([
      { slug: "pull-shark", name: "Pull Shark", tier: 3 },
      { slug: "starstruck", name: "Starstruck", tier: 3 },
      { slug: "quickdraw", name: "Quickdraw", tier: 1 },
      { slug: "pair-extraordinaire", name: "Pair Extraordinaire", tier: 4 },
    ]);
  });

  it("decodes basic HTML entities and caps names at 60 characters", () => {
    const longName = "A".repeat(75);
    const html = `
      <a href="/u?achievement=entities-test&amp;tab=achievements">
        <img alt="Achievement: Foo &amp; Bar &apos;Baz&#39; &quot;Q&quot; &lt;1&gt;" />
      </a>
      <a href="/u?achievement=long-name&amp;tab=achievements">
        <img alt="Achievement: ${longName}" />
      </a>
    `;
    expect(parseAchievements(html)).toEqual([
      { slug: "entities-test", name: `Foo & Bar 'Baz' "Q" <1>`, tier: 1 },
      { slug: "long-name", name: "A".repeat(60), tier: 1 },
    ]);
  });

  it("ignores invalid slugs and handles empty or malformed HTML safely", () => {
    const bad = `
      <a href="/u?achievement=bad_slug!&tab=achievements"><img alt="Achievement: Bad" /></a>
      <a href="/u?achievement=unclosed"><img alt="Achievement: Unclosed" />
    `;
    expect(parseAchievements("")).toEqual([]);
    expect(parseAchievements("not html at all")).toEqual([]);
    expect(parseAchievements(bad)).toEqual([]);
  });
});

describe("fetchAchievements and loadRecap integration", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns [] on HTTP 500 and never sends an authorization header", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seen.push({ url: String(input), auth: headers.get("authorization") });
      return new Response("error", { status: 500 });
    });
    await expect(fetchAchievements("octocat")).resolves.toEqual([]);
    expect(seen).toEqual([{ url: "https://github.com/octocat?tab=achievements", auth: null }]);
  });

  it("returns [] on network error without throwing", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("network down");
    });
    await expect(fetchAchievements("octocat")).resolves.toEqual([]);
  });

  it("does not fail loadRecap when achievements fetch fails", async () => {
    installFakes();
    const recap = await loadRecap(TOKEN, "octocat", YEAR);
    expect(recap.login).toBe("octocat");
    expect(recap.achievements).toBeUndefined();
  });

  it("attaches parsed achievements to loadRecap when present", async () => {
    installFakes();
    const origFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url === "https://github.com/octocat?tab=achievements") {
        return new Response(SAMPLE_HTML, { status: 200, headers: { "content-type": "text/html" } });
      }
      return origFetch(input, init);
    });
    const recap = await loadRecap(TOKEN, "octocat", YEAR);
    expect(recap.achievements).toEqual([
      { slug: "pull-shark", name: "Pull Shark", tier: 3 },
      { slug: "starstruck", name: "Starstruck", tier: 3 },
      { slug: "quickdraw", name: "Quickdraw", tier: 1 },
      { slug: "pair-extraordinaire", name: "Pair Extraordinaire", tier: 4 },
    ]);
  });
});
