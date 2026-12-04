import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  outputDirectory: string;
  buildCommand: string;
  rewrites: { source: string; destination: string }[];
};

describe("vercel.json", () => {
  it("builds the site and serves web/dist", () => {
    expect(config.outputDirectory).toBe("web/dist");
    expect(config.buildCommand).toContain("npm run build");
  });

  it("keeps the public URLs, then the JSON 404, then the single-page fallback", () => {
    expect(config.rewrites).toEqual([
      { source: "/api/recap/:login", destination: "/api/recap" },
      { source: "/api/avatar/:login", destination: "/api/avatar" },
      { source: "/api/search", destination: "/api/search" },
      { source: "/api/user/:login", destination: "/api/user" },
      { source: "/api/:path*", destination: "/api/not-found" },
      { source: "/(.*)", destination: "/index.html" },
    ]);
  });
});
