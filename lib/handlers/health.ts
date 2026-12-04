/** `GET /api/health`: is the service up, and is a GitHub token set? */

import { CACHE, json } from "../http.js";
import { currentYear, guarded } from "./shared.js";

export function health(request: Request): Promise<Response> {
  return guarded(request, async () =>
    json({ ok: true, github: Boolean(process.env.GITHUB_TOKEN?.trim()), year: currentYear() }, CACHE.health),
  );
}
