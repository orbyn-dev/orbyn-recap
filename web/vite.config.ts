import { renameSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { SITE_URL } from "../lib/seo";

/** The site's address has one source, lib/seo.ts: the static pages get it as %SITE_URL% at build time. */
const siteUrl = (): Plugin => ({
  name: "site-url",
  transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", SITE_URL),
});

/**
 * The built home page is renamed so Vercel has no static file for `/`: the page function serves it with
 * this year's title and reads this file as its template (vercel.json `includeFiles`). `_` keeps it off
 * every GitHub username, and vercel.json redirects its own address home.
 */
const homeThroughFunction = (): Plugin => ({
  name: "home-through-function",
  apply: "build",
  closeBundle: () => renameSync(resolve(__dirname, "dist/index.html"), resolve(__dirname, "dist/_app.html")),
});

export default defineConfig({
  plugins: [siteUrl(), homeThroughFunction()],
  build: {
    rollupOptions: { input: { main: resolve(__dirname, "index.html"), about: resolve(__dirname, "about.html"), stats: resolve(__dirname, "stats.html") } },
  },
  server: {
    port: 5390,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
