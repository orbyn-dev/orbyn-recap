// Keeps GitHub usernames out of analytics. Every event passes through `sanitizeEvent` before it leaves the browser:
// /octocat becomes /:login, /compare/a/b becomes /compare/:a/:b, and page titles become one fixed label per route.
// Pure on purpose: no DOM and no posthog import, so tests can load it.

type Bag = Record<string, unknown>;

/** The parts of a captured event that carry properties. */
export interface EventLike {
  event?: string;
  properties?: Bag;
  $set?: Bag;
  $set_once?: Bag;
  [key: string]: unknown;
}

/** Query keys that are safe to keep, and what each may hold. Anything else (a `login`, `user`, `q`...) is dropped. */
const QUERY_KEEP: Record<string, RegExp> = {
  year: /^\d{4}$/,
  guess: /^$/,
  t: /^[a-z0-9-]{1,24}$/,
  f: /^[a-z0-9-]{1,24}$/,
};

/** First path segments that are the site's own, not a username. */
const SITE_ROOTS = new Set(["about", "compare", "api", "assets", "ingest", "brand", "_app", "stats"]);

export const HOME_LABEL = "Orbyn Recap";
const KNOWN_TITLES = [/^GitHub Wrapped \d{4}: your GitHub year in review · Orbyn Recap$/, /^Orbyn Recap$/, /^About Orbyn Recap: a free GitHub Wrapped and year in review$/, /^Orbyn Recap stats: visitors and where they come from$/];

export type RouteKind = "home" | "about" | "person" | "card" | "compare" | "other";

const segments = (path: string) => path.split("/").filter(Boolean);

export function routeKind(path: string): RouteKind {
  const [first, second, third] = segments(path);
  if (!first) return "home";
  if (first === "about" && !second) return "about";
  if (first === "compare") return "compare";
  if (SITE_ROOTS.has(first)) return "other";
  if (!second) return "person";
  if (second === "card" && !third) return "card";
  return "person";
}

/** A pathname with every username replaced by a placeholder. */
export function cleanPath(path: string): string {
  const parts = segments(path);
  const [first, second, third] = parts;
  if (!first) return "/";
  if (first === "compare") return `/compare${second ? "/:a" : ""}${third ? "/:b" : ""}`;
  if (first === "api") {
    // /api/recap/octocat, /api/avatar/octocat, /api/user/octocat
    return parts.length >= 3 && ["recap", "avatar", "user"].includes(second!) ? `/api/${second}/:login` : `/${parts.slice(0, 3).join("/")}`;
  }
  if (SITE_ROOTS.has(first)) return `/${parts.join("/")}`;
  if (parts.length === 1) return "/:login";
  return second === "card" && !third ? "/:login/card" : `/:login/${parts.slice(1).join("/")}`;
}

/** A query string with only the allowed keys and shapes, in the order given. "" or "?year=2025". */
export function cleanQuery(query: string): string {
  const out = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(query)) {
    if (QUERY_KEEP[key]?.test(value)) out.append(key, value);
  }
  const text = out.toString().replace(/^guess=(?=&|$)/, "guess").replace(/&guess=(?=&|$)/, "&guess");
  return text ? `?${text}` : "";
}

/** A path with an optional query, as `$pathname`-like values carry it. */
function cleanLocal(value: string): string {
  const cut = value.search(/[?#]/);
  const path = cut < 0 ? value : value.slice(0, cut);
  const query = cut >= 0 && value[cut] === "?" ? value.slice(cut + 1).split("#")[0]! : "";
  return cleanPath(path) + cleanQuery(query);
}

/** A URL of this site is cleaned; one of another site keeps only its origin (a page there may name someone). */
export function cleanUrl(url: string, host: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url.startsWith("/") ? cleanLocal(url) : url;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return `${u.protocol}`;
  if (u.host !== host) return `${u.origin}/`;
  return `${u.origin}${cleanLocal(u.pathname + u.search)}`;
}

/** The one title each route reports. Home and About keep their own wording when it is exactly the site's. */
export function cleanTitle(title: string, path: string): string {
  switch (routeKind(path)) {
    case "person":
      return "Person";
    case "card":
      return "Card";
    case "compare":
      return "Compare";
    default:
      return KNOWN_TITLES.some((re) => re.test(title)) ? title : HOME_LABEL;
  }
}

const URLISH = /(url|path|referrer|href)/i;
const TITLEISH = /^(\$?title|\$?page_title|document_title)$/i;
const API_PATH = /\/api\/(recap|avatar|user)\/[^\s/?#"')]+/g;

const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);

function cleanValue(value: string, host: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return cleanUrl(value, host);
  if (value.startsWith("/")) return cleanLocal(value);
  return value;
}

/** Rewrites every href="..." inside an autocapture element chain. */
const cleanChain = (chain: string, host: string) => chain.replace(/href="([^"]*)"/g, (_m, v: string) => `href="${cleanValue(v, host)}"`);

function walk(value: unknown, key: string, host: string, path: string, depth: number): unknown {
  if (depth > 8) return value;
  if (typeof value === "string") {
    if (TITLEISH.test(key)) return cleanTitle(value, path);
    if (key === "$elements_chain") return cleanChain(value, host).replace(API_PATH, "/api/$1/:login");
    if (URLISH.test(key)) return cleanValue(value, host).replace(API_PATH, "/api/$1/:login");
    return value.replace(API_PATH, "/api/$1/:login");
  }
  if (Array.isArray(value)) return value.map((v) => walk(v, key, host, path, depth + 1));
  if (!isBag(value)) return value;
  const out: Bag = {};
  for (const [k, v] of Object.entries(value)) {
    // Heatmap data is keyed by page URL: the keys are rewritten and pages that now share a key are merged.
    if (key === "$heatmap_data") {
      const merged = cleanUrl(k, host);
      const next = walk(v, k, host, path, depth + 1);
      out[merged] = Array.isArray(out[merged]) && Array.isArray(next) ? [...(out[merged] as unknown[]), ...next] : next;
    } else out[k] = walk(v, k, host, path, depth + 1);
  }
  return out;
}

/** The path an event is about, to pick its title: its own address when it has one. */
function pathOf(props: Bag, host: string, fallback: string): string {
  const own = props.$pathname ?? props.$current_url;
  if (typeof own === "string") {
    try {
      return new URL(own, `https://${host}`).pathname;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * The event with every address, path and title made username-free.
 * `host` is this site's host (location.host); `here` is the page's pathname, used when an event carries none.
 * A null event stays null so it can be returned straight from posthog's `before_send`.
 */
export function sanitizeEvent<T extends EventLike>(event: T | null, host: string, here = "/"): T | null {
  if (!event) return null;
  const props = isBag(event.properties) ? event.properties : {};
  const path = pathOf(props, host, here);
  const out: EventLike = { ...event };
  for (const field of ["properties", "$set", "$set_once"] as const) {
    const bag = event[field];
    if (isBag(bag)) out[field] = walk(bag, field, host, path, 0) as Bag;
  }
  return out as T;
}
