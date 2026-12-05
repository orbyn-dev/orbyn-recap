import { describe, expect, it } from "vitest";
import { type Day, type Totals, fromParts, longestStreak, previousRange } from "../lib/recap.js";
import { parseSize, parseYear, validLogin } from "../lib/validate.js";

const day = (date: string, count: number, weekday: number): Day => ({ date, count, weekday });

describe("recap rules", () => {
  it("picks the longest run of active days as the streak", () => {
    const cal = [
      day("2026-01-01", 1, 4),
      day("2026-01-02", 2, 5),
      day("2026-01-03", 0, 6),
      day("2026-01-04", 3, 0),
      day("2026-01-05", 1, 1),
      day("2026-01-06", 5, 2),
    ];
    expect(longestStreak(cal)).toEqual({ days: 3, start: "2026-01-04", end: "2026-01-06" });
  });

  it("calls a year with no contributions dormant", () => {
    const totals: Totals = {
      contributions: 0, commits: 0, pull_requests: 0, issues: 0, reviews: 0,
      private_contributions: 0, repositories: 0, stars_given: 0, followers: 0,
    };
    const r = fromParts("x", null, "", 2026, totals, [day("2026-01-01", 0, 4)], [], []);
    expect(r.persona).toMatchObject({ id: "dormant", title: "Quiet year" });
    expect(r.busiest_day).toBeNull();
    expect(r.longest_streak.days).toBe(0);
  });
});

describe("validation", () => {
  it("follows GitHub's login rules", () => {
    for (const ok of ["a", "octocat", "kinqs-radio", "a1b2"]) expect(validLogin(ok), ok).toBe(true);
    for (const bad of ["", "-a", "a-", "a--b", "a b", "../x", "a.b", "x".repeat(40)]) expect(validLogin(bad), bad).toBe(false);
  });

  it("limits the year to 2008 through this year", () => {
    expect(parseYear(null, 2026)).toBe(2026);
    expect(parseYear("2008", 2026)).toBe(2008);
    expect(parseYear("2026", 2026)).toBe(2026);
    for (const bad of ["2007", "2027", "abc"]) expect(parseYear(bad, 2026), bad).toMatchObject({ code: "invalid_year" });
  });

  it("clamps the picture size", () => {
    expect([null, "abc", "1", "32", "100", "512", "9999"].map(parseSize)).toEqual([256, 256, 32, 32, 100, 512, 512]);
  });
});

describe("year on year", () => {
  it("compares a finished year with the whole year before", () => {
    expect(previousRange(2025, new Date("2026-12-05T10:00:00Z"))).toEqual({ from: "2024-01-01T00:00:00Z", to: "2024-12-31T23:59:59Z", through: null });
  });
  it("cuts the year before at today's date while the year is running", () => {
    expect(previousRange(2026, new Date("2026-12-05T10:00:00Z"))).toEqual({ from: "2025-01-01T00:00:00Z", to: "2025-12-05T23:59:59Z", through: "12-05" });
    expect(previousRange(2028, new Date("2028-02-29T10:00:00Z")).through).toBe("02-28");
  });
});
