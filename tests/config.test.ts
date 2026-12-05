import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  outputDirectory: string;
  buildCommand: string;
  redirects: { source: string; has?: { type: string; value: string }[]; destination: string; permanent: boolean }[];
  rewrites: { source: string; destination: string }[];
  cleanUrls: boolean;
  functions: Record<string, { includeFiles?: string }>;
};

describe("vercel.json", () => {
  it("builds the site and serves web/dist", () => {
    expect(config.outputDirectory).toBe("web/dist");
    expect(config.buildCommand).toContain("npm run build");
    // /about is about.html: one address per page, no .html duplicates.
    expect(config.cleanUrls).toBe(true);
    // The page function reads the built app from disk, never through the (possibly protected) deployment.
    expect(config.functions["api/page.ts"]?.includeFiles).toBe("web/dist/_app.html");
  });

  it("moves the old vercel.app address to the site's own domain, one permanent hop per page", () => {
    expect(config.redirects).toEqual([
      // `/:path*` doesn't match the bare root on Vercel: the old home page needs its own line.
      { source: "/", has: [{ type: "host", value: "orbyn-recap.vercel.app" }], destination: "https://githubrecap.orbyn.dev/", permanent: true },
      {
        source: "/:path*",
        has: [{ type: "host", value: "orbyn-recap.vercel.app" }],
        destination: "https://githubrecap.orbyn.dev/:path*",
        permanent: true,
      },
      // The built home page's own address: the page function serves it at /.
      { source: "/_app", destination: "/", permanent: true },
      { source: "/_app.html", destination: "/", permanent: true },
    ]);
  });

  it("keeps robots and the sitemap, the public URLs, the JSON 404, the PostHog proxy, then every page through the page function", () => {
    expect(config.rewrites).toEqual([
      { source: "/robots.txt", destination: "/api/robots" },
      { source: "/sitemap.xml", destination: "/api/sitemap" },
      { source: "/api/recap/:login", destination: "/api/recap" },
      { source: "/api/avatar/:login", destination: "/api/avatar" },
      { source: "/api/search", destination: "/api/search" },
      { source: "/api/user/:login", destination: "/api/user" },
      { source: "/api/stats", destination: "/api/stats" },
      { source: "/api/:path*", destination: "/api/not-found" },
      // PostHog through our own address, so blockers and cookies stay out of it: assets first, then events.
      { source: "/ingest/static/:path(.*)", destination: "https://us-assets.i.posthog.com/static/:path" },
      { source: "/ingest/array/:path(.*)", destination: "https://us-assets.i.posthog.com/array/:path" },
      { source: "/ingest/:path(.*)", destination: "https://us.i.posthog.com/:path" },
      // `/:path*` doesn't match the bare root on Vercel: the home page needs its own line.
      { source: "/", destination: "/api/page" },
      { source: "/:path*", destination: "/api/page" },
    ]);
  });
});

describe("site address", () => {
  it("is written into the static pages from lib/seo.ts at build time", () => {
    const vite = readFileSync(new URL("../web/vite.config.ts", import.meta.url), "utf8");
    expect(vite).toContain('from "../lib/seo"');
    for (const page of ["index.html", "about.html", "stats.html"]) expect(readFileSync(new URL(`../web/${page}`, import.meta.url), "utf8")).toContain("%SITE_URL%");
  });
});
