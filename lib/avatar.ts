/**
 * Profile pictures from `https://github.com/{login}.png?size={px}`: the documented avatar URL.
 * It answers 404 for an unknown login and redirects to GitHub's CDN. Nothing here sends credentials.
 */

const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 2;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export type AvatarFailure = "not_found" | "upstream";

export class AvatarError extends Error {
  constructor(
    readonly kind: AvatarFailure,
    message: string,
  ) {
    super(message);
  }
}

export interface Avatar {
  contentType: string;
  bytes: Uint8Array;
}

export async function fetchAvatar(login: string, size: number): Promise<Avatar> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(`https://github.com/${login}.png`);
  url.searchParams.set("size", String(size));

  let res: Response | undefined;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    try {
      res = await fetch(url, { redirect: "manual", signal, headers: { "user-agent": "orbyn-recap" } });
    } catch (e) {
      const timedOut = e instanceof Error && e.name === "TimeoutError";
      throw new AvatarError("upstream", timedOut ? "request timed out" : "request failed");
    }
    if (res.status < 300 || res.status >= 400) break;
    const location = res.headers.get("location");
    await res.body?.cancel();
    if (!location || hop === MAX_REDIRECTS) throw new AvatarError("upstream", "too many redirects");
    try {
      url = new URL(location, url);
    } catch {
      throw new AvatarError("upstream", "bad redirect");
    }
    if (url.protocol !== "https:") throw new AvatarError("upstream", "redirect left https");
  }
  if (!res) throw new AvatarError("upstream", "no response");

  if (res.status === 404) throw new AvatarError("not_found", "no picture");
  if (!res.ok) throw new AvatarError("upstream", `status ${res.status}`);

  const contentType = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const accepted = TYPES.find((t) => t === contentType);
  if (!accepted) throw new AvatarError("upstream", "not an accepted image type");
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new AvatarError("upstream", "image is over 1 MB");

  // The length header can be absent or wrong, so count the bytes as they arrive.
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body?.getReader();
  if (!reader) throw new AvatarError("upstream", "empty image");
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new AvatarError("upstream", "image is over 1 MB");
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof AvatarError) throw e;
    throw new AvatarError("upstream", "read failed");
  }
  if (total === 0) throw new AvatarError("upstream", "empty image");
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return { contentType: accepted, bytes };
}
