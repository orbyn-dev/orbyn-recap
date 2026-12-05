/**
 * `GET /api/stats`: the public numbers on /stats, read from four PostHog insights shared publicly.
 * A shared insight's page carries its computed result; this reads that and passes on counts only
 * (never the insight's owner, query or anything else on the page). No PostHog key is needed.
 */

import { json } from "../http.js";
import { guarded } from "./shared.js";

/** The public share tokens of the four insights (also visible to anyone with the share link). */
export const SHARES = {
  usage: "H8oPh2gkuvOmE1gJORJSL-U7xQiO5g",
  visits: "U-At8Utff-VMaeSX4xtz6RAIsbNE7A",
  countries: "mWwXAJReG4SCRWVmAfYO4UsClrDaEA",
  sources: "v0IkJuNX8ixpXz2teOQ2KOjGIJSv2w",
} as const;

const CACHE_STATS = "public, max-age=300, s-maxage=900, stale-while-revalidate=86400";
const TOP = 10;

interface Series {
  label?: string;
  custom_name?: string | null;
  breakdown_value?: string | number | null;
  aggregated_value?: number;
  count?: number;
  data?: number[];
  days?: string[];
}

export interface Stats {
  usage: { recaps: number; stories: number; games: number; shares: number };
  days: { day: string; visits: number; pageviews: number }[];
  countries: { code: string; visits: number }[];
  sources: { source: string; visits: number }[];
}

/** The result series inside a shared insight's page, or null when the page has none. */
export function readShared(html: string): Series[] | null {
  const m = /id="posthog-exported-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m?.[1]) return null;
  try {
    let data: unknown = JSON.parse(m[1]);
    if (typeof data === "string") data = JSON.parse(data);
    const result = (data as { insight?: { result?: unknown } }).insight?.result;
    return Array.isArray(result) ? (result as Series[]) : null;
  } catch {
    return null;
  }
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const total = (s: Series | undefined) => num(s?.aggregated_value ?? s?.count);

/** Turns the four results into the page's numbers. Ranked lists keep the top ten. */
export function buildStats(r: { usage: Series[]; visits: Series[]; countries: Series[]; sources: Series[] }): Stats {
  const byEvent = (event: string) => r.usage.find((s) => s.label === event);
  const [visits, pageviews] = [r.visits.find((s) => s.custom_name === "Visits") ?? r.visits[0], r.visits.find((s) => s.custom_name === "Pageviews") ?? r.visits[1]];
  const days = (visits?.days ?? []).map((day, i) => ({ day: String(day).slice(0, 10), visits: num(visits?.data?.[i]), pageviews: num(pageviews?.data?.[i]) }));
  const ranked = (list: Series[]) =>
    list
      .map((s) => ({ key: String(s.breakdown_value ?? s.label ?? ""), visits: total(s) }))
      .filter((x) => x.key && x.visits > 0)
      .sort((a, b) => b.visits - a.visits)
      .slice(0, TOP);
  return {
    usage: { recaps: total(byEvent("recap_launched")), stories: total(byEvent("story_completed")), games: total(byEvent("game_finished")), shares: total(byEvent("poster_shared")) },
    days,
    // Only real two-letter codes: PostHog's "$$_posthog_breakdown_null_$$" and the like are left out.
    countries: ranked(r.countries).filter((x) => /^[A-Z]{2}$/.test(x.key)).map((x) => ({ code: x.key, visits: x.visits })),
    sources: ranked(r.sources).filter((x) => !x.key.startsWith("$$")).map((x) => ({ source: x.key, visits: x.visits })),
  };
}

async function fetchShared(token: string): Promise<Series[]> {
  const res = await fetch(`https://us.posthog.com/embedded/${token}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`share ${res.status}`);
  const result = readShared(await res.text());
  if (!result) throw new Error("share without a result");
  return result;
}

export function stats(request: Request): Promise<Response> {
  return guarded(request, async () => {
    try {
      const [usage, visits, countries, sources] = await Promise.all([SHARES.usage, SHARES.visits, SHARES.countries, SHARES.sources].map(fetchShared));
      return json(buildStats({ usage: usage!, visits: visits!, countries: countries!, sources: sources! }), CACHE_STATS);
    } catch (e) {
      console.error("stats unavailable:", e instanceof Error ? e.message : "unknown");
      return json({ error: { code: "stats_unavailable", message: "Stats are unavailable right now." } }, "no-store", 502);
    }
  });
}
