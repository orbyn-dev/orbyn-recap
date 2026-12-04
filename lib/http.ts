import { type ApiError } from "./errors.js";

/** What the CDN may keep. The browser copy is shorter than the CDN copy. */
export const CACHE = {
  recap: "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
  avatar: "public, max-age=86400, s-maxage=86400",
  health: "public, max-age=300",
  search: "public, max-age=300, s-maxage=3600",
  user: "public, max-age=3600, s-maxage=86400",
  none: "no-store",
} as const;

export function json(body: unknown, cacheControl: string, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cacheControl },
  });
}

/** An error is never cached. */
export function errorResponse(e: ApiError): Response {
  const body: { error: string; code?: string } = { error: e.message };
  if (e.code) body.code = e.code;
  const res = json(body, CACHE.none, e.status);
  if (e.status === 405) res.headers.set("allow", "GET, HEAD");
  return res;
}
