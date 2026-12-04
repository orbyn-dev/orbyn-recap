/** `GET /api/user/{login}`: is this a real GitHub person, and when did they join? */

import { ApiError, isOrganization, noToken, notFound, userNotFound } from "../errors.js";
import { FetchError, lookupOwner } from "../github.js";
import { CACHE, json } from "../http.js";
import { parseLogin } from "../validate.js";
import { fetchFailure, guarded, loginOf } from "./shared.js";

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
