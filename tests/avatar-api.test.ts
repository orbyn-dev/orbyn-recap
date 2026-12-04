import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import avatarFn from "../api/avatar.js";
import { type Fakes, PNG, TOKEN, image, installFakes } from "./fakes.js";

let fakes: Fakes;

beforeEach(() => {
  process.env.GITHUB_TOKEN = TOKEN;
  fakes = installFakes();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GITHUB_TOKEN;
});

const avatar = (path: string) => avatarFn.fetch(new Request(`https://recap.test${path}`));
const sizesAsked = () => fakes.calls.filter((c) => c.url.startsWith("https://github.com/")).map((c) => new URL(c.url).searchParams.get("size"));

describe("avatar", () => {
  it("serves the picture same-origin with its type and cache headers", async () => {
    const res = await avatar("/api/avatar/octocat?s=128");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400, s-maxage=86400");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });

  it("sends no credentials on any hop, even with a token set", async () => {
    await avatar("/api/avatar/octocat");
    expect(fakes.calls.length).toBe(2);
    expect(fakes.calls.map((c) => new URL(c.url).origin)).toEqual(["https://github.com", "https://avatars.githubusercontent.com"]);
    for (const call of fakes.calls) expect(call.authorization).toBeNull();
  });

  it("clamps the size to 32 through 512 and defaults to 256", async () => {
    for (const q of ["", "?s=1", "?s=100", "?s=9999", "?s=nope", "?s=-5"]) {
      expect((await avatar(`/api/avatar/octocat${q}`)).status, q).toBe(200);
    }
    expect(sizesAsked()).toEqual(["256", "32", "100", "512", "256", "256"]);
  });

  it("works without a GitHub token: none is needed", async () => {
    delete process.env.GITHUB_TOKEN;
    expect((await avatar("/api/avatar/octocat")).status).toBe(200);
  });

  it("answers 404 for an unknown user, never cached", async () => {
    const res = await avatar("/api/avatar/ghost");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "No profile picture." });
  });

  it("rejects an invalid login with 400 and code invalid_login, without asking GitHub", async () => {
    for (const login of ["-a", "a--b", "a.b"]) {
      const res = await avatar(`/api/avatar/${login}`);
      expect(res.status, login).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect((await res.json()).code).toBe("invalid_login");
    }
    expect(fakes.calls).toHaveLength(0);
  });

  it("turns an upstream failure into 502, never cached", async () => {
    const res = await avatar("/api/avatar/boom");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects more than 2 redirects with 502", async () => {
    expect((await avatar("/api/avatar/loop")).status).toBe(502);
    expect(fakes.calls).toHaveLength(3);
  });

  it("rejects a picture over 1 MB, counting bytes as they arrive", async () => {
    // No Content-Length: the stream is longer than 1 MB.
    fakes.avatar.huge = () => {
      const chunk = new Uint8Array(256 * 1024);
      let sent = 0;
      return image(
        "image/png",
        new ReadableStream({
          pull(controller) {
            if (sent++ < 5) controller.enqueue(chunk);
            else controller.close();
          },
        }),
      );
    };
    const res = await avatar("/api/avatar/huge");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects a declared size over 1 MB", async () => {
    fakes.avatar.big = () => new Response(PNG as BodyInit, { headers: { "content-type": "image/png", "content-length": String(2 * 1024 * 1024) } });
    expect((await avatar("/api/avatar/big")).status).toBe(502);
  });

  it("rejects a type outside the allowlist", async () => {
    for (const type of ["text/html", "image/svg+xml", "application/octet-stream"]) {
      fakes.avatar.page = () => image(type, "<svg/>");
      expect((await avatar("/api/avatar/page")).status, type).toBe(502);
    }
  });

  it("accepts each allowed type, ignoring parameters and case", async () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif", "IMAGE/PNG; charset=binary"]) {
      fakes.avatar.pic = () => image(type);
      const res = await avatar("/api/avatar/pic");
      expect(res.status, type).toBe(200);
      expect(res.headers.get("content-type")).toBe(type.split(";")[0]?.toLowerCase());
    }
  });

  it("rejects an empty body and a redirect that leaves https", async () => {
    fakes.avatar.empty = () => image("image/png", "");
    expect((await avatar("/api/avatar/empty")).status).toBe(502);
    fakes.avatar.plain = () => new Response(null, { status: 302, headers: { location: "http://avatars.example.test/x" } });
    expect((await avatar("/api/avatar/plain")).status).toBe(502);
  });
});
