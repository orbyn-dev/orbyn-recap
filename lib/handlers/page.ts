/** The app's HTML pages, each with its own head tags and first text for crawlers. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError, methodNotAllowed, noToken } from "../errors.js";
import { FetchError } from "../github.js";
import { errorResponse } from "../http.js";
import { loadRecap } from "../recap.js";
import * as seo from "../seo.js";
import { parseYear, validLogin } from "../validate.js";
import { currentYear } from "./shared.js";

const PAGE_CACHE = { found: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400", missing: "public, max-age=0, s-maxage=600", none: "no-store" };
const FALLBACK_TEMPLATE = '<!doctype html><html lang="en"><head><meta charset="utf-8" /><!--seo--><!--/seo--></head><body><main id="app"><!--pre--><!--/pre--></main></body></html>';
let template: string | null = null;

/** The built home page. Vite writes it as index.html; the build renames it (see web/vite.config.ts) so `/` reaches this function. */
const TEMPLATE_FILE = "_app.html";

/** Only our own index.html will do: a login wall or an error page in its place would be served as the app. */
const isOurs = (html: string) => html.includes("<!--seo-->") && html.includes("<!--pre-->");

/**
 * The built home page, read once. On Vercel it is bundled with the function (vercel.json `includeFiles`),
 * so no request goes back to the deployment (previews sit behind a login). Locally, Vite serves it.
 */
async function pageTemplate(origin: string, fetchFn: typeof fetch): Promise<string> {
  if (template) return template;
  if (process.env.VERCEL) {
    try {
      const html = await readFile(join(process.cwd(), "web/dist", TEMPLATE_FILE), "utf8");
      if (isOurs(html)) return (template = html);
    } catch {
      // the bare template below: a request would come back to this function
    }
    return FALLBACK_TEMPLATE;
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
 * Every path that is not a static file or `/api`: the home page (its title carries this year), a person's year (`/{login}`, `/{login}/card`), a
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

  if (parts.length === 0) return render(seo.homeMeta(now), seo.homeBody(now), 200, PAGE_CACHE.found);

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
    const meta: seo.PageMeta = { title: `@${login}: GitHub Wrapped ${year} · ${seo.SITE_NAME}`, description: seo.HOME.description, canonical: seo.personPath(login, year, now), robots: "noindex, follow" };
    return render(meta, seo.plainBody(`@${login} on GitHub`, seo.HOME.description), 200, PAGE_CACHE.none);
  }
}

