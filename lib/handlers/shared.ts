// handlers/ owns one file per endpoint behind api/*.ts; this one holds what they share.
/** What every handler shares: the method guard, the login in a path, the year and GitHub-failure helpers. */

import { ApiError, githubDown, githubRateLimited, isOrganization, methodNotAllowed, userNotFound } from "../errors.js";
import { FetchError, lookupOwner } from "../github.js";
import { errorResponse } from "../http.js";

export const currentYear = () => new Date().getUTCFullYear();

/** The login a rewrite passes as `?login=`, or the last path segment of `/api/{route}/{login}`. */
export function loginOf(url: URL, route: string): string | null {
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
export async function guarded(request: Request, run: (url: URL) => Promise<Response>): Promise<Response> {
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
export async function missingUser(token: string, login: string): Promise<ApiError> {
  try {
    return (await lookupOwner(token, login)).kind === "organization" ? isOrganization() : userNotFound();
  } catch {
    return userNotFound();
  }
}

export function fetchFailure(e: FetchError): ApiError {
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
