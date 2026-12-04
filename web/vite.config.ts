import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { SITE_URL } from "../lib/seo";

/** The site's address has one source, lib/seo.ts: the static pages get it as %SITE_URL% at build time. */
const siteUrl = (): Plugin => ({
  name: "site-url",
  transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", SITE_URL),
});

export default defineConfig({
  plugins: [siteUrl()],
  build: {
    rollupOptions: { input: { main: resolve(__dirname, "index.html"), about: resolve(__dirname, "about.html") } },
  },
  server: {
    port: 5390,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
