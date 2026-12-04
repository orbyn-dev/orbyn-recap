// Acceptance test for Guess your year (docs/design.md). Lead-owned: change the design first.
import { describe, expect, it } from "vitest";
import type { Recap } from "../web/src/data/api.js";
import { buildRounds, scoreChoice, scoreSlider } from "../web/src/game/guess-score.js";

const days = (n: number) => Array.from({ length: n }, (_, i) => ({ date: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`, count: 1, weekday: i % 7 }));

function recap(over: Partial<Recap> = {}): Recap {
  return {
    login: "octo",
    name: "Octo",
    avatar_url: "",
    year: 2026,
    totals: { contributions: 1200, commits: 900, pull_requests: 40, issues: 5, reviews: 9, private_contributions: 0, repositories: 6, stars_given: 3, followers: 1 },
    calendar: days(365),
    weekdays: [5, 10, 80, 20, 20, 20, 5],
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99, 12],
    active_days: 200,
    busiest_day: null,
    longest_streak: { days: 21, start: "2026-03-01", end: "2026-03-21" },
    languages: [
      { name: "Rust", color: "#dea584", share: 0.6 },
      { name: "Go", color: "#00ADD8", share: 0.3 },
    ],
    top_repos: [
      { name: "octo/a", commits: 500, stars: 1, language: "Rust", color: "#dea584", private: false },
      { name: "octo/b", commits: 200, stars: 0, language: "Go", color: "#00ADD8", private: false },
      { name: "secret", commits: 900, stars: 0, language: null, color: "#888", private: true },
    ],
    persona: { id: "x", title: "X", line: "x" },
    ...over,
  } as Recap;
}

describe("guess rounds", () => {
  it("asks six rounds in story order, each tied to its scene", () => {
    const rounds = buildRounds(recap());
    expect(rounds.map((r) => r.id)).toEqual(["total", "weekdays", "months", "streak", "languages", "repositories"]);
    for (const r of rounds) expect(r.scene).toBe(r.id);
  });

  it("knows the true answers", () => {
    const byId = Object.fromEntries(buildRounds(recap()).map((r) => [r.id, r]));
    expect(byId.total!.answer).toBe(1200);
    expect(byId.weekdays!.answer).toBe("Tue");
    expect(byId.months!.answer).toBe("Nov");
    expect(byId.streak!.answer).toBe(21);
    expect(byId.languages!.answer).toBe("Rust");
    expect(byId.repositories!.answer).toBe("octo/a");
  });

  it("uses the slider ranges and choice sets of the design", () => {
    const byId = Object.fromEntries(buildRounds(recap()).map((r) => [r.id, r]));
    expect(byId.total).toMatchObject({ kind: "slider", min: 0, max: 50000, scale: "log" });
    expect(byId.streak).toMatchObject({ kind: "slider", min: 0, max: 365, scale: "linear" });
    expect(byId.weekdays!.options).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    expect(byId.months!.options).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    const langs = byId.languages!.options!;
    expect(langs).toHaveLength(4);
    expect(new Set(langs).size).toBe(4);
    expect(langs).toContain("Rust");
    expect(langs).toContain("Go");
  });

  it("never offers a private repository and shuffles the same way every time", () => {
    const a = buildRounds(recap()).find((r) => r.id === "repositories")!;
    expect(a.options).not.toContain("secret");
    expect([...a.options!].sort()).toEqual(["octo/a", "octo/b"]);
    expect(buildRounds(recap()).find((r) => r.id === "repositories")!.options).toEqual(a.options);
    expect(buildRounds(recap()).find((r) => r.id === "languages")!.options).toEqual(buildRounds(recap()).find((r) => r.id === "languages")!.options);
  });

  it("skips rounds that can't make a fair question", () => {
    const ids = buildRounds(
      recap({
        totals: { ...recap().totals, contributions: 0 },
        longest_streak: { days: 0, start: null, end: null },
        languages: [],
        top_repos: [{ name: "octo/a", commits: 5, stars: 0, language: null, color: "#888", private: false }],
      }),
    ).map((r) => r.id);
    expect(ids).toEqual(["weekdays", "months"]);
  });

  it("uses the year's real length for the streak slider", () => {
    const leap = buildRounds(recap({ year: 2028, calendar: days(366) })).find((r) => r.id === "streak")!;
    expect(leap.max).toBe(366);
  });
});

describe("scoring", () => {
  it("scores sliders by log distance, zero beyond a factor of four", () => {
    expect(scoreSlider(1200, 1200)).toBe(100);
    expect(scoreSlider(0, 0)).toBe(100);
    expect(scoreSlider(4803, 1200)).toBe(0);
    expect(scoreSlider(10, 1200)).toBe(0);
    expect(scoreSlider(2400, 1200)).toBe(Math.round(100 * (1 - Math.abs(Math.log(2401) - Math.log(1201)) / Math.log(4))));
  });

  it("scores choices, with half points for a neighbouring day or month", () => {
    const byId = Object.fromEntries(buildRounds(recap()).map((r) => [r.id, r]));
    expect(scoreChoice(byId.weekdays!, "Tue")).toBe(100);
    expect(scoreChoice(byId.weekdays!, "Mon")).toBe(50);
    expect(scoreChoice(byId.weekdays!, "Wed")).toBe(50);
    expect(scoreChoice(byId.weekdays!, "Fri")).toBe(0);
    expect(scoreChoice(byId.months!, "Dec")).toBe(50);
    expect(scoreChoice(byId.languages!, "Rust")).toBe(100);
    expect(scoreChoice(byId.languages!, "Go")).toBe(0);
    expect(scoreChoice(byId.repositories!, "octo/b")).toBe(0);
  });

  it("wraps neighbours round the week and the year", () => {
    const sat = buildRounds(recap({ weekdays: [1, 1, 1, 1, 1, 1, 90], months: [90, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }));
    expect(scoreChoice(sat.find((r) => r.id === "weekdays")!, "Sun")).toBe(50);
    expect(scoreChoice(sat.find((r) => r.id === "months")!, "Dec")).toBe(50);
  });
});
