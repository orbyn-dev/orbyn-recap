/** `GET /api/search?q=`: people whose username or name matches, for the username field. */

import { ApiError, noToken } from "../errors.js";
import { FetchError, searchPeople } from "../github.js";
import { CACHE, json } from "../http.js";
import { parseSearch } from "../validate.js";
import { fetchFailure, guarded } from "./shared.js";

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
