import { describe, expect, it } from "vitest";
import { cleanPath, cleanQuery, cleanTitle, cleanUrl, sanitizeEvent } from "../web/src/data/analytics-sanitize.js";

const HOST = "githubrecap.orbyn.dev";
const ORIGIN = `https://${HOST}`;

describe("cleanPath", () => {
  it("replaces every username", () => {
    expect(cleanPath("/")).toBe("/");
    expect(cleanPath("/about")).toBe("/about");
    expect(cleanPath("/octocat")).toBe("/:login");
    expect(cleanPath("/octocat/")).toBe("/:login");
    expect(cleanPath("/octocat/card")).toBe("/:login/card");
    expect(cleanPath("/compare")).toBe("/compare");
    expect(cleanPath("/compare/a")).toBe("/compare/:a");
    expect(cleanPath("/compare/a/b")).toBe("/compare/:a/:b");
    expect(cleanPath("/api/recap/octocat")).toBe("/api/recap/:login");
    expect(cleanPath("/assets/main-abc.js")).toBe("/assets/main-abc.js");
    expect(cleanPath("/octocat/anything/else")).toBe("/:login/anything/else");
  });
});

describe("cleanQuery", () => {
  it("keeps year, guess, t and f, and nothing login-like", () => {
    expect(cleanQuery("year=2025&guess&t=depth&f=story")).toBe("?year=2025&guess&t=depth&f=story");
    expect(cleanQuery("year=2025&login=octocat&q=octocat&user=x")).toBe("?year=2025");
    expect(cleanQuery("t=octocat%20x&year=abc")).toBe("");
    expect(cleanQuery("")).toBe("");
  });
});

describe("cleanUrl", () => {
  it("cleans our own addresses and cuts other sites to their origin", () => {
    expect(cleanUrl(`${ORIGIN}/octocat?year=2024&x=octocat#top`, HOST)).toBe(`${ORIGIN}/:login?year=2024`);
    expect(cleanUrl(`${ORIGIN}/compare/a/b`, HOST)).toBe(`${ORIGIN}/compare/:a/:b`);
    expect(cleanUrl("https://github.com/octocat?tab=x", HOST)).toBe("https://github.com/");
    expect(cleanUrl("https://www.google.com/search?q=octocat+recap", HOST)).toBe("https://www.google.com/");
  });
});

describe("cleanTitle", () => {
  it("gives each route one label", () => {
    expect(cleanTitle("Mona Lisa (@octocat): GitHub Wrapped 2025", "/octocat")).toBe("Person");
    expect(cleanTitle("Mona · 2025 · Orbyn Recap", "/octocat/card")).toBe("Card");
    expect(cleanTitle("@a vs @b: GitHub Wrapped 2025, side by side", "/compare/a/b")).toBe("Compare");
    expect(cleanTitle("About Orbyn Recap: a free GitHub Wrapped and year in review", "/about")).toBe("About Orbyn Recap: a free GitHub Wrapped and year in review");
    expect(cleanTitle("GitHub Wrapped 2026: your GitHub year in review · Orbyn Recap", "/")).toBe("GitHub Wrapped 2026: your GitHub year in review · Orbyn Recap");
  });
  it("never lets a stale person title through on the home page", () => {
    expect(cleanTitle("Mona (@octocat): GitHub Wrapped 2025", "/")).toBe("Orbyn Recap");
  });
});

describe("sanitizeEvent", () => {
  it("rewrites addresses and titles on every property, including $set and $set_once", () => {
    const out = sanitizeEvent(
      {
        event: "$pageview",
        properties: {
          $current_url: `${ORIGIN}/octocat?year=2025&login=octocat`,
          $pathname: "/octocat",
          $prev_pageview_pathname: "/compare/a/b",
          $prev_pageview_url: `${ORIGIN}/octocat/card?t=depth`,
          $referrer: `${ORIGIN}/torvalds`,
          title: "Mona (@octocat): GitHub Wrapped 2025",
          $title: "Mona (@octocat): GitHub Wrapped 2025",
          scene: "hello",
        },
        $set: { $current_url: `${ORIGIN}/octocat`, $referrer: "https://github.com/octocat" },
        $set_once: { $initial_current_url: `${ORIGIN}/octocat`, $initial_pathname: "/octocat", $initial_referrer: `${ORIGIN}/torvalds` },
      },
      HOST,
    )!;
    expect(out.properties).toMatchObject({
      $current_url: `${ORIGIN}/:login?year=2025`,
      $pathname: "/:login",
      $prev_pageview_pathname: "/compare/:a/:b",
      $prev_pageview_url: `${ORIGIN}/:login/card?t=depth`,
      $referrer: `${ORIGIN}/:login`,
      title: "Person",
      $title: "Person",
      scene: "hello",
    });
    expect(out.$set).toEqual({ $current_url: `${ORIGIN}/:login`, $referrer: "https://github.com/" });
    expect(out.$set_once).toEqual({ $initial_current_url: `${ORIGIN}/:login`, $initial_pathname: "/:login", $initial_referrer: `${ORIGIN}/:login` });
  });

  it("cleans heatmap keys, web vitals, autocapture links and api paths in errors", () => {
    const heat = sanitizeEvent({ event: "$$heatmap", properties: { $current_url: `${ORIGIN}/octocat`, $heatmap_data: { [`${ORIGIN}/octocat`]: [{ x: 1 }], [`${ORIGIN}/torvalds`]: [{ x: 2 }] } } }, HOST)!;
    expect(heat.properties!.$heatmap_data).toEqual({ [`${ORIGIN}/:login`]: [{ x: 1 }, { x: 2 }] });
    const vital = sanitizeEvent({ event: "$web_vitals", properties: { $current_url: `${ORIGIN}/compare/a/b`, $pathname: "/compare/a/b" } }, HOST)!;
    expect(vital.properties).toEqual({ $current_url: `${ORIGIN}/compare/:a/:b`, $pathname: "/compare/:a/:b" });
    const click = sanitizeEvent({ event: "$autocapture", properties: { $current_url: `${ORIGIN}/`, $elements_chain: 'a:href="/octocat"attr__href="/octocat";nth-child="1"' } }, HOST)!;
    expect(click.properties!.$elements_chain).not.toContain("octocat");
    const err = sanitizeEvent({ event: "$exception", properties: { $current_url: `${ORIGIN}/`, $exception_list: [{ value: "Failed to fetch /api/recap/octocat?year=2025" }] } }, HOST)!;
    expect(JSON.stringify(err)).not.toContain("octocat");
  });

  it("passes null through and keeps events without properties", () => {
    expect(sanitizeEvent(null, HOST)).toBeNull();
    expect(sanitizeEvent({ event: "x" }, HOST)).toEqual({ event: "x" });
  });
});
