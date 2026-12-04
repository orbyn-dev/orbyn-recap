/** The request handlers behind `api/*.ts`. Each takes a web `Request` and returns a web `Response`. */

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
import { parseLogin, parseSearch, parseSize, parseYear } from "./validate.js";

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
