import { describe, expect, it } from "vitest";
import { buildStats, readShared } from "../lib/handlers/stats.js";

const page = (result: unknown) =>
  `<html><script id="posthog-exported-data" type="application/json">${JSON.stringify(JSON.stringify({ insight: { result, created_by: { email: "owner@example.com" } } }))}</script></html>`;

describe("stats", () => {
  it("reads a shared insight's result and nothing else", () => {
    expect(readShared(page([{ label: "AU", aggregated_value: 3 }]))).toEqual([{ label: "AU", aggregated_value: 3 }]);
    expect(readShared("<html>no data</html>")).toBeNull();
    expect(readShared('<script id="posthog-exported-data">not json</script>')).toBeNull();
  });

  it("builds the page's numbers: totals, days, and ranked countries and sources", () => {
    const s = buildStats({
      usage: [
        { label: "recap_launched", aggregated_value: 12 },
        { label: "story_completed", aggregated_value: 7 },
        { label: "poster_shared", aggregated_value: 3 },
      ],
      visits: [
        { custom_name: "Visits", days: ["2026-12-04", "2026-12-05"], data: [1, 4] },
        { custom_name: "Pageviews", days: ["2026-12-04", "2026-12-05"], data: [2, 5] },
      ],
      countries: [
        { breakdown_value: "US", aggregated_value: 2 },
        { breakdown_value: "AU", aggregated_value: 9 },
        { breakdown_value: "$$_posthog_breakdown_null_$$", aggregated_value: 4 },
      ],
      sources: [{ breakdown_value: "$direct", aggregated_value: 5 }, { breakdown_value: "news.ycombinator.com", aggregated_value: 0 }],
    });
    expect(s.usage).toEqual({ recaps: 12, stories: 7, games: 0, shares: 3 });
    expect(s.days).toEqual([
      { day: "2026-12-04", visits: 1, pageviews: 2 },
      { day: "2026-12-05", visits: 4, pageviews: 5 },
    ]);
    expect(s.countries).toEqual([
      { code: "AU", visits: 9 },
      { code: "US", visits: 2 },
    ]);
    expect(s.sources).toEqual([{ source: "$direct", visits: 5 }]);
    expect(JSON.stringify(s)).not.toContain("example.com");
  });
});
