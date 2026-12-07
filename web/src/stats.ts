// The Stats page: public numbers for the last 30 days, read from /api/stats and drawn in the site's own style.
// Visits are a strip of day squares, like the recap's calendar; countries and sources are ranked bars.
import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/about.css";
import "./styles/stats.css";
import { onNavigate, siteNav } from "./app/nav";
import { startAnalytics } from "./data/analytics";
import { fmt, h, plural, prettyDate, riseAll } from "./ui/anim";
import { initTheme } from "./ui/theme";

interface Stats {
  usage: { recaps: number; stories: number; games: number; shares: number };
  days: { day: string; visits: number; pageviews: number }[];
  countries: { code: string; visits: number }[];
  sources: { source: string; visits: number }[];
}

initTheme();
startAnalytics(); // pageviews only
onNavigate((url) => location.assign(url));
document.getElementById("nav-slot")?.replaceWith(siteNav());

const root = document.getElementById("stats")!;
const countryName = (() => {
  try {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return (code: string) => names.of(code) ?? code;
  } catch {
    return (code: string) => code;
  }
})();
/** A country code as its flag: two regional indicator letters. */
const flag = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
const sourceName = (s: string) => (s === "$direct" ? "Direct or an app" : s.replace(/^www\./, ""));

function section(title: string, ...body: Node[]): HTMLElement {
  return h("section", { class: "stats-section" }, h("h2", { text: title }), ...body);
}

function tiles(u: Stats["usage"]): HTMLElement {
  const items: [number, string][] = [
    [u.recaps, "recaps opened"],
    [u.stories, "stories watched to the end"],
    [u.games, "Guess your year games"],
    [u.shares, "posters saved or shared"],
  ];
  return h("div", { class: "stats-tiles" }, ...items.map(([n, label]) => h("div", { class: "stats-tile" }, h("span", { class: "stats-num", text: fmt(n) }), h("span", { class: "caption", text: label }))));
}

/** One square per day, darker on busier days, with the busiest day's count as the scale. */
function strip(days: Stats["days"]): HTMLElement {
  const max = Math.max(1, ...days.map((d) => d.visits));
  const visits = days.reduce((t, d) => t + d.visits, 0);
  const views = days.reduce((t, d) => t + d.pageviews, 0);
  const cells = days.map((d) => {
    const level = d.visits === 0 ? 0 : Math.min(4, 1 + Math.floor((d.visits / max) * 3.999));
    const label = `${prettyDate(d.day)}: ${plural(d.visits, "visit")}, ${plural(d.pageviews, "pageview")}`;
    return h("span", { class: `stats-day l${level}`, attrs: { title: label, role: "img", "aria-label": label } });
  });
  const first = days[0]?.day;
  const last = days[days.length - 1]?.day;
  return h(
    "div",
    {},
    h("p", { class: "stats-sum" }, h("strong", { text: fmt(visits) }), ` ${visits === 1 ? "visit" : "visits"} · `, h("strong", { text: fmt(views) }), ` ${views === 1 ? "pageview" : "pageviews"}`),
    h("div", { class: "stats-strip", attrs: { role: "group", "aria-label": "Visits per day", style: `--n:${Math.max(1, days.length)}` } }, ...cells),
    h("div", { class: "stats-ends caption", attrs: { "aria-hidden": "true" } }, h("span", { text: first ? prettyDate(first) : "" }), h("span", { text: last ? prettyDate(last) : "" })),
  );
}

function ranked(rows: { name: string; mark?: string; value: number }[]): HTMLElement {
  if (!rows.length) return h("p", { class: "caption", text: "No visits yet." });
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h(
    "ol",
    { class: "stats-list" },
    ...rows.map((r) => {
      const bar = h("span", { class: "stats-bar" });
      bar.style.setProperty("--w", `${Math.max(2, (r.value / max) * 100)}%`);
      return h(
        "li",
        {},
        h("span", { class: "stats-name" }, ...(r.mark ? [h("span", { class: "stats-flag", text: r.mark, attrs: { "aria-hidden": "true" } })] : []), h("span", { class: "stats-label", text: r.name })),
        h("span", { class: "stats-track" }, bar),
        h("span", { class: "stats-val", text: fmt(r.value) }),
      );
    }),
  );
}

let inFlight = false;

async function load(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const res = await fetch("/api/stats");
    if (!res.ok) throw new Error(String(res.status));
    const s = (await res.json()) as Stats;
    const parts = [
      section("Recaps, stories and shares", tiles(s.usage)),
      section("Visits per day", strip(s.days)),
      section("Where visitors are", ranked(s.countries.map((c) => ({ name: countryName(c.code), mark: flag(c.code), value: c.visits })))),
      section("Where visits come from", ranked(s.sources.map((x) => ({ name: sourceName(x.source), value: x.visits })))),
    ];
    root.replaceChildren(...parts);
    riseAll(parts);
  } catch {
    const retry = h("button", { class: "btn btn-ghost", text: "Try again", attrs: { type: "button" } });
    retry.addEventListener("click", () => {
      retry.disabled = true;
      void load();
    });
    root.replaceChildren(h("div", { class: "stats-empty" }, h("p", { class: "caption", text: "Stats unavailable." }), retry));
  } finally {
    inFlight = false;
  }
}

void load();
