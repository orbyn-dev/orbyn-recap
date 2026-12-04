/** `GET /api/recap/{login}?year=`: one person's year of public GitHub activity. */

import { ApiError, noToken, notFound } from "../errors.js";
import { FetchError } from "../github.js";
import { CACHE, json } from "../http.js";
import { loadRecap } from "../recap.js";
import { parseLogin, parseYear } from "../validate.js";
import { currentYear, fetchFailure, guarded, loginOf, missingUser } from "./shared.js";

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
