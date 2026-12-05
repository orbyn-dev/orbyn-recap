/**
 * What search engines and link previews read: the head tags and the first text of each page.
 * Pure: the page handler (handlers/page.ts) fetches the recap and the HTML template, this module writes them.
 */

import type { Recap } from "./recap.js";

/** The site's one public address. `web/.env` carries the same value for the static pages (a test checks). */
export const SITE_URL = (process.env.SITE_URL ?? "https://githubrecap.orbyn.dev").replace(/\/+$/, "");
export const SITE_NAME = "Orbyn Recap";
export const OG_IMAGE = { path: "/og.png", width: 1200, height: 630, alt: "Orbyn Recap: your GitHub year in review, one square for each day" };

/**
 * What people type into search for this: "GitHub Wrapped" and the year first, then "GitHub year in review"
 * and "GitHub recap" (search results and launch listings, December 2026). Titles lead with those words.
 */
export function homeMeta(year: number): PageMeta {
  return {
    title: `GitHub Wrapped ${year}: your GitHub year in review · ${SITE_NAME}`,
    description: `See your GitHub Wrapped ${year}: an animated year in review of your contributions, longest streak, busiest days, top languages and repos. Free, no sign-in.`,
    canonical: "/",
    robots: "index, follow",
  };
}

/** The year-free description, for pages that have no year of their own. */
export const HOME = {
  description:
    "See any GitHub user's year as an animated story, a GitHub Wrapped: contributions, streaks, busiest days, languages and top repositories. Free, no sign-in, public data only.",
};

export interface PageMeta {
  title: string;
  description: string;
  /** Path and query of the preferred URL, starting with "/". */
  canonical: string;
  robots: "index, follow" | "noindex, follow";
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmt = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string) => `${fmt(n)} ${n === 1 ? one : `${one}s`}`;
const argmax = (xs: number[]) => xs.reduce((best, x, i) => (x > xs[best]! ? i : best), 0);

/** The person's page: `/{login}`, with `?year=` only for a past year. */
export function personPath(login: string, year: number, currentYear: number): string {
  return year === currentYear ? `/${login}` : `/${login}?year=${year}`;
}

/** One sentence of facts from the recap, the same facts the story shows. */
export function personFacts(r: Recap): string {
  const t = r.totals.contributions;
  const parts = [`${plural(t, "contribution")} in ${r.year}`];
  if (t > 0) {
    if (r.longest_streak.days > 1) parts.push(`a ${r.longest_streak.days}-day longest streak`);
    parts.push(`busiest on ${WEEKDAYS[argmax(r.weekdays)]}s and in ${MONTHS[argmax(r.months)]}`);
    const top = r.languages[0];
    if (top) parts.push(`mostly ${top.name}`);
  }
  return parts.join(", ");
}

export function personMeta(r: Recap, currentYear: number, opts: { card?: boolean } = {}): PageMeta {
  const who = r.name && r.name !== r.login ? `${r.name} (@${r.login})` : `@${r.login}`;
  return {
    title: `${who}: GitHub Wrapped ${r.year} · ${SITE_NAME}`,
    description: `${personFacts(r)}. See @${r.login}'s GitHub Wrapped ${r.year}, an animated year in review.`,
    canonical: personPath(r.login, r.year, currentYear),
    // The card page is the same year as a poster: the story page is the one to index.
    robots: opts.card ? "noindex, follow" : "index, follow",
  };
}

export function compareMeta(a: string, b: string, year: number, currentYear: number): PageMeta {
  return {
    title: `@${a} vs @${b}: GitHub Wrapped ${year}, side by side · ${SITE_NAME}`,
    description: `Compare @${a} and @${b} on GitHub in ${year}: contributions, streaks, weekdays, languages and more, day by day.`,
    canonical: year === currentYear ? `/compare/${a}/${b}` : `/compare/${a}/${b}?year=${year}`,
    // Every pair of people would be a page: only the people themselves are indexed.
    robots: "noindex, follow",
  };
}

export const NOT_FOUND: PageMeta = {
  title: `Page not found · ${SITE_NAME}`,
  description: HOME.description,
  canonical: "/",
  robots: "noindex, follow",
};

/** The head tags the template's `<!--seo-->` block is replaced with. */
export function headTags(m: PageMeta, opts: { indexable?: boolean } = {}): string {
  const url = `${SITE_URL}${m.canonical}`;
  // Preview deployments are never indexed, whatever the page says.
  const robots = opts.indexable === false ? "noindex, nofollow" : m.robots;
  const image = `${SITE_URL}${OG_IMAGE.path}`;
  const tags = [
    `<title>${escapeHtml(m.title)}</title>`,
    `<meta name="description" content="${escapeHtml(m.description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${escapeHtml(m.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(m.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(OG_IMAGE.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(m.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(m.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ];
  return tags.join("\n    ");
}

/** The text a crawler that runs no script reads in `#app`; the app replaces it on start. */
export function personBody(r: Recap): string {
  const who = r.name ?? `@${r.login}`;
  return [
    `<div class="pre">`,
    `<h1>${escapeHtml(who)}: GitHub Wrapped ${r.year}</h1>`,
    `<p>${escapeHtml(`@${r.login} made ${personFacts(r)}.`)}</p>`,
    `<p><a href="/">Make your own GitHub Wrapped</a> · <a href="/about">About ${SITE_NAME}</a></p>`,
    `</div>`,
  ].join("");
}

/** The home page's first text: what the landing says, plus what a recap holds. */
export function homeBody(year: number): string {
  return [
    `<div class="pre">`,
    `<h1>GitHub Wrapped ${year}: your year on GitHub, one day at a time</h1>`,
    `<p>${SITE_NAME} turns a GitHub user's public activity for a year into a short animated year in review: total contributions on a calendar of every day, busiest weekday and month, longest streak, top languages, pull requests and reviews, and top repositories. Type a username to start. It's free, with no sign-in.</p>`,
    `<p><a href="/about">How ${SITE_NAME} works</a></p>`,
    `</div>`,
  ].join("");
}

export function plainBody(heading: string, text: string): string {
  return `<div class="pre"><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(text)}</p><p><a href="/">${SITE_NAME}: your GitHub Wrapped and year in review</a> · <a href="/about">About</a></p></div>`;
}

/** Swaps the template's marked head and body blocks. A template without the markers is returned with the head prepended to </head>. */
export function fillTemplate(template: string, head: string, body: string): string {
  const seo = /<!--seo-->[\s\S]*?<!--\/seo-->/;
  const pre = /<!--pre-->[\s\S]*?<!--\/pre-->/;
  let out = seo.test(template) ? template.replace(seo, () => `<!--seo-->\n    ${head}\n    <!--/seo-->`) : template.replace("</head>", () => `${head}\n</head>`);
  out = pre.test(out) ? out.replace(pre, () => `<!--pre-->${body}<!--/pre-->`) : out;
  return out;
}

export function robotsTxt(indexable: boolean): string {
  // Search and answer crawlers are welcome: being found is the point of the site.
  if (!indexable) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

export function sitemapXml(): string {
  const urls = ["/", "/about", "/stats"].map((p) => `  <url><loc>${SITE_URL}${p === "/" ? "/" : p}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
