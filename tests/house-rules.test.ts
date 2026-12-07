import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_COPY } from "../web/src/data/api.js";
import {
  githubDown,
  githubRateLimited,
  invalidLogin,
  invalidQuery,
  invalidYear,
  isOrganization,
  methodNotAllowed,
  noPicture,
  noToken,
  notFound,
  pictureFailed,
  userNotFound,
} from "../lib/errors.js";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function themeBlock(css: string, header: string): string {
  const start = css.indexOf(header);
  if (start < 0) throw new Error(`Missing CSS block: ${header}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

describe("Pass 582: Less-Text Policy", () => {
  it("keeps client error copy at or under 6 words", () => {
    for (const [kind, text] of Object.entries(ERROR_COPY)) {
      expect(words(text), `${kind}: "${text}"`).toBeLessThanOrEqual(6);
    }
  });

  it("keeps API error copy at or under 6 words", () => {
    const errors = [
      invalidLogin(),
      invalidYear(2008, 2026),
      invalidQuery(),
      notFound(),
      methodNotAllowed(),
      userNotFound(),
      isOrganization(),
      githubRateLimited(),
      githubDown(),
      noToken(),
      noPicture(),
      pictureFailed(),
    ];
    for (const err of errors) {
      expect(words(err.message), err.message).toBeLessThanOrEqual(6);
    }
  });

  it("keeps empty and unavailable states concise with primary action on stats error", () => {
    const stats = read("web/src/stats.ts");
    expect(stats).toContain('"No visits yet."');
    expect(stats).toContain('"Stats unavailable."');
    expect(stats).toContain('"Try again"');
    expect(stats).not.toContain("The numbers are unavailable right now.");

    const people = read("web/src/ui/people.ts");
    expect(people).toContain('"No people match"');

    const page = read("lib/handlers/page.ts");
    expect(page).toContain('"Nothing at this address."');

    const emptyCopy = [
      "No visits yet.",
      "Stats unavailable.",
      "No people match",
      "Nothing at this address.",
      "Nothing to chart this year.",
      "No language data this year.",
      "No repository commits this year.",
      "No streak this year.",
      "No shared activity this year.",
      "Not enough language data.",
      "No languages in common.",
    ];
    for (const text of emptyCopy) expect(words(text), text).toBeLessThanOrEqual(6);

    expect(read("web/src/story/scenes/bars.ts")).toContain('"Nothing to chart this year."');
    expect(read("web/src/story/scenes/languages.ts")).toContain('"No language data this year."');
    expect(read("web/src/story/scenes/repositories.ts")).toContain('"No repository commits this year."');
    expect(read("web/src/story/scenes/streak.ts")).toContain('"No streak this year."');
    expect(read("web/src/story/scenes/together.ts")).toContain('"No shared activity this year."');
    expect(read("web/src/data/compare-data.ts")).toContain('"Not enough language data."');
    expect(read("web/src/data/compare-data.ts")).toContain('"No languages in common."');
  });
});

describe("Pass 582: surface and semantic tokens", () => {
  const tokens = read("web/src/styles/tokens.css");

  it("aligns Light, Dark, and Dim surface and semantic tokens", () => {
    const light = themeBlock(tokens, ':root,\n:root[data-theme="light"]');
    expect(light).toContain("--th-bg-page: #f6f6f6;");
    expect(light).toContain("--th-bg-card: #ffffff;");
    expect(light).toContain("--th-card-bg: #ffffff;");
    expect(light).toContain("--st-warning-solid: #c2710a;");
    expect(light).toContain("--st-warning-fg: #8f5004;");
    expect(light).toContain("--st-danger-fg: #c22020;");

    const dark = themeBlock(tokens, ':root[data-theme="dark"]');
    expect(dark).toContain("--th-bg-page: #000000;");
    expect(dark).toContain("--th-bg-card: #0a0a0a;");
    expect(dark).toContain("--st-warning-fg: #fbbf24;");
    expect(dark).toContain("--st-danger-fg: #f05252;");

    const dim = themeBlock(tokens, ':root[data-theme="dim"]');
    expect(dim).toContain("--th-bg-page: #101010;");
    expect(dim).toContain("--th-bg-card: #161616;");
    expect(dim).toContain("--th-card-on-page: #161616;");
    expect(dim).toContain("--st-warning-fg: #fbbf24;");
    expect(dim).toContain("--st-warning-solid: #fbbf24;");
    expect(dim).toContain("--st-danger-fg: #f05252;");
    expect(dim).toContain("--st-danger-solid: #f05252;");
  });

  it("keeps Recap accent palette and sets font-variant-ligatures: none on mono text", () => {
    const base = read("web/src/styles/base.css");
    expect(base).toContain("--hl: oklch(62.3% 0.214 259.815);");
    expect(base).toContain("--hl: oklch(70.5% 0.213 47.604);");
    expect(base).toContain("--hl: hsl(82 64% 72%);");
    expect(base).toContain("font-variant-ligatures: none;");
    expect(read("web/src/styles/story.css")).toContain("font-variant-ligatures: none;");
    expect(read("web/src/styles/about.css")).toContain("font-variant-ligatures: none;");

    for (const html of ["web/index.html", "web/about.html", "web/stats.html"]) {
      expect(read(html), html).toContain('content="#f6f6f6" media="(prefers-color-scheme: light)"');
    }
  });
});

function toolChildren(src: string, cls: string): string[] {
  const marker = `class: "${cls}"`;
  const idx = src.indexOf(marker);
  if (idx < 0) throw new Error(`Missing ${marker}`);
  const afterObj = src.indexOf("}", idx);
  const comma = src.indexOf(",", afterObj);
  let depth = 1;
  let cur = "";
  const items: string[] = [];
  for (let i = comma + 1; i < src.length && depth > 0; i++) {
    const ch = src[i]!;
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) break;
    } else if (ch === "," && depth === 1) {
      if (cur.trim()) items.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

describe("Pass 582: top-bar control budget", () => {
  it("uses 44px height on the story bar and caps right-side controls at 3", () => {
    expect(read("web/src/styles/tokens.css")).toContain("--titlebar: 44px;");
    const storyCss = read("web/src/styles/story.css");
    expect(storyCss).toMatch(/\.story-bar\s*\{[^}]*height:\s*var\(--titlebar\)/);

    const storyTools = toolChildren(read("web/src/story/player.ts"), "story-tools");
    expect(storyTools).toHaveLength(3);

    const navTools = toolChildren(read("web/src/app/nav.ts"), "nav-right");
    expect(navTools.length).toBeLessThanOrEqual(3);
  });
});
