// app/ owns the page shell: routes, URLs and tab titles, and the landing, loader and card pages they open.

import { isLogin } from "../data/api";
import type { Field } from "../field/field";
import { parseCompare, showCompare, type CompareRoute } from "../compare/compare";
import { home } from "./landing";
import { start } from "./loading";
import { onNavigate, footer, siteNav } from "./nav";

/** What the pages share: the root element, the canvas of day cells and the page now showing. */
export const shell = {} as { app: HTMLElement; field: Field };

export interface Route {
  login: string;
  year: number | null;
  /** The poster on its own, without the story. */
  card?: boolean;
  /** Play the story as a game: a question before each scene. */
  guess?: boolean;
  /** The studio's template and format, from the card page's address. */
  template?: string;
  format?: string;
  /** The poster's picked stats ("contributions,yoy,…") and "0" when its badges or achievements are off. */
  stats?: string;
  badges?: string;
  achievements?: string;
}

/** The page now showing: how to take it down, the request in flight, and the year the form offers. */
export const state: { teardown: (() => void) | null; pending: AbortController | null; thisYear: number } = {
  teardown: null,
  pending: null,
  thisYear: new Date().getFullYear(),
};

function parseRoute(): Route | CompareRoute | "home" {
  let path: string;
  try {
    path = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ""));
  } catch {
    return "home"; // a malformed % escape is not a page
  }
  const parts = path.split("/");
  const year = Number(new URLSearchParams(location.search).get("year")) || null;
  const [first = "", second] = parts;
  if (!first) return "home";
  const pair = parseCompare(parts.join("/"), year);
  if (pair) return pair;
  const query = new URLSearchParams(location.search);
  const choice = {
    template: query.get("t") ?? undefined,
    format: query.get("f") ?? undefined,
    stats: query.get("s") ?? undefined,
    badges: query.get("b") ?? undefined,
    achievements: query.get("a") ?? undefined,
  };
  if (parts.length === 1 && isLogin(first)) return { login: first, year, guess: query.has("guess") };
  if (parts.length === 2 && second === "card" && isLogin(first)) return { login: first, year, card: true, ...choice };
  return "home";
}

export function urlFor(r: Route): string {
  const base = `/${r.login}`;
  const path = r.card ? `${base}/card` : base;
  const query = new URLSearchParams();
  if (r.year) query.set("year", String(r.year));
  if (r.card && r.template) query.set("t", r.template);
  if (r.card && r.format) query.set("f", r.format);
  if (r.card && r.stats) query.set("s", r.stats);
  if (r.card && r.badges === "0") query.set("b", "0");
  if (r.card && r.achievements === "0") query.set("a", "0");
  // The game flag leads: /name?guess&year=2025.
  const text = [r.guess && !r.card ? "guess" : "", query.toString()].filter(Boolean).join("&");
  return text ? `${path}?${text}` : path;
}

export function leave() {
  state.teardown?.();
  state.teardown = null;
  state.pending?.abort();
  state.pending = null;
}

export const compareHost = {
  get app() {
    return shell.app;
  },
  thisYear: () => state.thisYear,
  header: siteNav,
  footer,
  go: (url: string) => {
    history.pushState(null, "", url);
    go();
  },
  clearField: () => {
    shell.field.shimmer(false);
    shell.field.to([], { spread: 0 });
  },
};

/** The tab's title as the app moves between pages; the same wording the server writes for a fresh load (lib/seo.ts). */
/** Matches the server's home title (lib/seo.ts homeMeta). */
const homeTitle = () => `GitHub Wrapped ${state.thisYear}: your GitHub year in review · Orbyn Recap`;
export const pageTitle = (text: string) => (document.title = `${text} · Orbyn Recap`);

export function go() {
  const r = parseRoute();
  if (r === "home") {
    document.title = homeTitle();
    home();
  } else if ("a" in r) {
    pageTitle(r.b ? `@${r.a} vs @${r.b}: GitHub Wrapped ${r.year ?? state.thisYear}, side by side` : `Compare @${r.a} on GitHub`);
    leave();
    state.teardown = showCompare(r, compareHost);
  } else void start(r);
}

/** Shows the page for the address, and follows the browser's links and back button from then on. */
export function startRouter(app: HTMLElement, field: Field): void {
  shell.app = app;
  shell.field = field;
  onNavigate((url) => compareHost.go(url));
  window.addEventListener("popstate", go);
  go();
}
