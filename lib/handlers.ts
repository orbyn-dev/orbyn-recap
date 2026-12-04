/** The request handlers behind `api/*.ts`. Each takes a web `Request` and returns a web `Response`. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AvatarError, fetchAvatar } from "./avatar.js";
import {
  ApiError,
  githubDown,
  githubRateLimited,
  isOrganization,
  methodNotAllowed,
  noPicture,
  noToken,
  notFound,
  pictureFailed,
  userNotFound,
} from "./errors.js";
import { FetchError, lookupOwner, searchPeople } from "./github.js";
import { CACHE, errorResponse, json } from "./http.js";
import { loadRecap } from "./recap.js";
import * as seo from "./seo.js";
import { parseLogin, parseSearch, parseSize, parseYear, validLogin } from "./validate.js";

const currentYear = () => new Date().getUTCFullYear();

/** The login a rewrite passes as `?login=`, or the last path segment of `/api/{route}/{login}`. */
function loginOf(url: URL, route: string): string | null {
  const fromQuery = url.searchParams.get("login");
  if (fromQuery) return fromQuery;
  const match = new RegExp(`^/api/${route}/([^/]+)/?$`).exec(url.pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Runs a handler for GET and HEAD only, turning every thrown `ApiError` into its JSON body. */
async function guarded(request: Request, run: (url: URL) => Promise<Response>): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return errorResponse(methodNotAllowed());
  try {
    return await run(new URL(request.url));
  } catch (e) {
    if (e instanceof ApiError) return errorResponse(e);
    console.error("unexpected error:", e instanceof Error ? e.name : "unknown");
    return errorResponse(githubDown());
  }
}

/** A recap that found no user: tell an organization from a name nobody has. */
async function missingUser(token: string, login: string): Promise<ApiError> {
  try {
    return (await lookupOwner(token, login)).kind === "organization" ? isOrganization() : userNotFound();
  } catch {
    return userNotFound();
  }
}

function fetchFailure(e: FetchError): ApiError {
  switch (e.kind) {
    case "not_found":
      return userNotFound();
    case "rate_limited":
      console.warn("GitHub rate limit reached");
      return githubRateLimited();
    case "upstream":
      console.error("GitHub upstream error:", e.message);
      return githubDown();
  }
}

export function recap(request: Request): Promise<Response> {
  return guarded(request, async (url) => {
    const raw = loginOf(url, "recap");
    if (raw === null) throw notFound();
    const login = parseLogin(raw);
    if (login instanceof ApiError) throw login;
    const year = parseYear(url.searchParams.get("year"), currentYear());
    if (year instanceof ApiError) throw year;

    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token) throw noToken();
    try {
      return json(await loadRecap(token, login, year), CACHE.recap);
    } catch (e) {
      if (e instanceof FetchError) throw e.kind === "not_found" ? await missingUser(token, login) : fetchFailure(e);
      throw e;
    }
  });
}

/** `GET /api/search?q=`: people whose username or name matches, for the username field. */
export function search(request: Request): Promise<Response> {
  return guarded(request, async (url) => {
    const q = parseSearch(url.searchParams.get("q"));
    if (q instanceof ApiError) throw q;
    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token) throw noToken();
    try {
      return json({ results: await searchPeople(token, q) }, CACHE.search);
    } catch (e) {
      if (e instanceof FetchError) throw fetchFailure(e);
      throw e;
    }
  });
}

/** `GET /api/user/{login}`: is this a real GitHub person, and when did they join? */
export function user(request: Request): Promise<Response> {
  return guarded(request, async (url) => {
    const raw = loginOf(url, "user");
    if (raw === null) throw notFound();
    const login = parseLogin(raw);
    if (login instanceof ApiError) throw login;
    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token) throw noToken();
    try {
      const owner = await lookupOwner(token, login);
      if (owner.kind === "organization") throw isOrganization();
      if (owner.kind === "none") throw userNotFound();
      return json({ login: owner.login, name: owner.name, created_year: owner.createdYear }, CACHE.user);
    } catch (e) {
      if (e instanceof FetchError) throw fetchFailure(e);
      throw e;
    }
  });
}

export function avatar(request: Request): Promise<Response> {
  return guarded(request, async (url) => {
    const raw = loginOf(url, "avatar");
    if (raw === null) throw notFound();
    const login = parseLogin(raw);
    if (login instanceof ApiError) throw login;
    try {
      const image = await fetchAvatar(login, parseSize(url.searchParams.get("s")));
      return new Response(image.bytes as BodyInit, {
        status: 200,
        headers: {
          "content-type": image.contentType,
          "cache-control": CACHE.avatar,
          "x-content-type-options": "nosniff",
        },
      });
    } catch (e) {
      if (!(e instanceof AvatarError)) throw e;
      if (e.kind === "not_found") throw noPicture();
      console.warn(`avatar fetch for ${login} failed: ${e.message}`);
      throw pictureFailed();
    }
  });
}

export function health(request: Request): Promise<Response> {
  return guarded(request, async () =>
    json({ ok: true, github: Boolean(process.env.GITHUB_TOKEN?.trim()), year: currentYear() }, CACHE.health),
  );
}

/** Anything under `/api` that no route claimed. */
export function apiNotFound(_request?: Request): Promise<Response> {
  return Promise.resolve(errorResponse(notFound()));
}

// ---- Pages: the app's HTML, with each page's own head tags and first text for crawlers ----

const PAGE_CACHE = { found: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400", missing: "public, max-age=0, s-maxage=600", none: "no-store" };
const FALLBACK_TEMPLATE = '<!doctype html><html lang="en"><head><meta charset="utf-8" /><!--seo--><!--/seo--></head><body><main id="app"><!--pre--><!--/pre--></main></body></html>';
let template: string | null = null;

/** Only our own index.html will do: a login wall or an error page in its place would be served as the app. */
const isOurs = (html: string) => html.includes("<!--seo-->") && html.includes("<!--pre-->");

/**
 * The built index.html, read once. On Vercel it is bundled with the function (vercel.json `includeFiles`),
 * so no request goes back to the deployment (previews sit behind a login). Locally, Vite serves it.
 */
async function pageTemplate(origin: string, fetchFn: typeof fetch): Promise<string> {
  if (template) return template;
  if (process.env.VERCEL) {
    try {
      const html = await readFile(join(process.cwd(), "web/dist/index.html"), "utf8");
      if (isOurs(html)) return (template = html);
    } catch {
      // fall through to a request
    }
  }
  try {
    const res = await fetchFn(`${origin}/index.html`);
    const html = res.ok ? await res.text() : "";
    if (isOurs(html)) return (template = html);
  } catch {
    // fall through: the bare template still carries the right head
  }
  return FALLBACK_TEMPLATE;
}

function html(body: string, status: number, cacheControl: string): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": cacheControl } });
}

/**
 * Every path that is not a static file or `/api`: a person's year (`/{login}`, `/{login}/card`), a
 * comparison (`/compare/{a}/{b}`), or a real 404. People always get the app; crawlers get the same
 * page with its own title, description and first paragraph.
 */
export async function page(request: Request, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return errorResponse(methodNotAllowed());
  const url = new URL(request.url);
  const path = url.pathname.startsWith("/api/page") ? `/${url.searchParams.get("path") ?? ""}` : url.pathname;
  const parts = path.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const now = currentYear();
  const indexable = process.env.VERCEL_ENV === "production";
  const tpl = await pageTemplate(url.origin, fetchFn);
  const render = (meta: seo.PageMeta, body: string, status: number, cache: string) =>
    html(seo.fillTemplate(tpl, seo.headTags(meta, { indexable }), body), status, cache);
  const notFoundPage = () => render(seo.NOT_FOUND, seo.plainBody("Page not found", "There's nothing at this address. Look up a GitHub user's year instead."), 404, PAGE_CACHE.missing);

  const year = parseYear(url.searchParams.get("year"), now);
  if (year instanceof ApiError) return notFoundPage();

  if (parts.length === 3 && parts[0] === "compare" && validLogin(parts[1]!) && validLogin(parts[2]!)) {
    const meta = seo.compareMeta(parts[1]!, parts[2]!, year, now);
    return render(meta, seo.plainBody(`@${parts[1]} and @${parts[2]} on GitHub in ${year}`, meta.description), 200, PAGE_CACHE.found);
  }
  const card = parts.length === 2 && parts[1] === "card";
  if (!((parts.length === 1 || card) && validLogin(parts[0]!))) return notFoundPage();

  const login = parts[0]!;
  const token = process.env.GITHUB_TOKEN?.trim();
  try {
    if (!token) throw noToken();
    const r = await loadRecap(token, login, year);
    return render(seo.personMeta(r, now, { card }), seo.personBody(r), 200, PAGE_CACHE.found);
  } catch (e) {
    if (e instanceof FetchError && e.kind === "not_found") return notFoundPage();
    // GitHub is slow or down: still serve the app, just without this person's facts, and keep it out of caches.
    const meta: seo.PageMeta = { title: `@${login} on GitHub · ${seo.SITE_NAME}`, description: seo.HOME.description, canonical: seo.personPath(login, year, now), robots: "noindex, follow" };
    return render(meta, seo.plainBody(`@${login} on GitHub`, seo.HOME.description), 200, PAGE_CACHE.none);
  }
}

export function robots(_request?: Request): Response {
  return new Response(seo.robotsTxt(process.env.VERCEL_ENV === "production"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": CACHE.recap } });
}

export function sitemap(_request?: Request): Response {
  return new Response(seo.sitemapXml(), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": CACHE.recap } });
}
