/** `GET /api/avatar/{login}?s=`: a person's picture, fetched and re-served from our own origin. */

import { AvatarError, fetchAvatar } from "../avatar.js";
import { ApiError, noPicture, notFound, pictureFailed } from "../errors.js";
import { CACHE } from "../http.js";
import { parseLogin, parseSize } from "../validate.js";
import { guarded, loginOf } from "./shared.js";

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
