# Deployment

Deployment, environment configuration and verification for Orbyn Recap (`orbyn-dev/orbyn-recap`), live at [githubrecap.orbyn.dev](https://githubrecap.orbyn.dev). Product-line setup and shared architecture live in [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc); route handlers and caching details live in [architecture.md](architecture.md).

## Domain and architecture

Orbyn Recap deploys as a single Vercel project (`framework: null` in [vercel.json](../vercel.json)):

- **Static front end (`web/`):** Vite 8 + TypeScript built into `web/dist` with three HTML entries (`index.html`, `about.html`, `stats.html`). During build, the `homeThroughFunction` plugin in [web/vite.config.ts](../web/vite.config.ts) renames `web/dist/index.html` to `web/dist/_app.html` so `/` has no static file and routes through `api/page.ts`.
- **Serverless API (`api/`, `lib/`):** Ten thin Vercel Function wrappers in `api/` (`avatar`, `health`, `not-found`, `page`, `recap`, `robots`, `search`, `sitemap`, `stats`, `user`) running on Node.js `24.x` (`engines.node` in [package.json](../package.json)) and delegating to web-standard `fetch` handlers in `lib/handlers/`.
- **Public domain:** `https://githubrecap.orbyn.dev` (canonical default in [lib/seo.ts](../lib/seo.ts), injected into static HTML pages at build time via `%SITE_URL%`).

## Local development and staging

### Local commands

Requires Node.js `24.x` and a GitHub personal access token with public access only.

Install dependencies at the root and in `web/`:

```bash
npm ci
cd web && npm ci && cd ..
```

Run the combined local server (functions in `api/` plus Vite middleware on one port):

```bash
GITHUB_TOKEN=<token> npm run dev
```

- Listens on `http://127.0.0.1:8787` (override with `PORT`).
- Mirrors the core API, page, `/robots.txt` and `/sitemap.xml` routes from `vercel.json` via [scripts/dev.ts](../scripts/dev.ts). Note that `scripts/dev.ts` does not proxy `/ingest/*` to PostHog.
- Without `GITHUB_TOKEN`, the server logs a warning and API calls requiring GitHub (`/api/recap/*`, `/api/user/*`, `/api/search`) return `503`.

For front-end-only iteration alongside the root dev server:

```bash
cd web && npm run dev
```

- Serves the Vite dev server on `http://localhost:5390` (`strictPort: true` in [web/vite.config.ts](../web/vite.config.ts)) and proxies `/api` requests to `http://127.0.0.1:8787`.

Verification and build scripts:

| Command | Scope | What it runs |
| --- | --- | --- |
| `npm run typecheck` | Root (`api/`, `lib/`, `tests/`, `scripts/`) | `tsc --noEmit` |
| `npm test` | Root (`tests/`) | `vitest run` (handler and pure module tests with mocked `fetch`) |
| `npm run build` | Root -> `web/` | `npm --prefix web ci && npm --prefix web run build` |
| `cd web && npm run check` | `web/` | `tsc --noEmit` |
| `cd web && npm run build` | `web/` | `tsc --noEmit && vite build` into `web/dist` |

CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) runs the `Server` job (`npm ci`, `npm run typecheck`, `npm test`) and `Web` job (`cd web && npm ci && npm run build`) on Node 24 for pushes to `main` and pull requests.

### Staging and Vercel preview deployments

Every pull request or non-production branch on Vercel runs as a Preview deployment (`VERCEL_ENV` is `"preview"` rather than `"production"`):

- **Search indexing disabled:** When `VERCEL_ENV !== "production"`, `api/page.ts` emits `<meta name="robots" content="noindex, nofollow" />` on every rendered page, and `/robots.txt` (`lib/handlers/site.ts`) returns `User-agent: *\nDisallow: /\n`.
- **Protected previews:** When `VERCEL` is set, `api/page.ts` reads `web/dist/_app.html` from disk (`includeFiles` in `vercel.json`) instead of fetching `${origin}/index.html` over HTTP, so preview deployments behind Vercel Deployment Protection do not loop or serve a login wall.
- **Preview secrets:** Configure `GITHUB_TOKEN` in Vercel Project Settings -> Environment Variables for both **Production** and **Preview** scopes, mark it Sensitive, and redeploy after changes.

## Production deployment

### Vercel configuration

Vercel builds and routes directly from [vercel.json](../vercel.json):

- **Framework preset:** Other (`"framework": null`), root directory set to the repository root.
- **Node.js runtime:** `24.x` from `package.json` `engines.node`.
- **Build command:** `cd web && npm ci && npm run build`.
- **Output directory:** `web/dist`.
- **Clean URLs:** `"cleanUrls": true` serves `web/dist/about.html` at `/about` and `web/dist/stats.html` at `/stats`.
- **Bundled template:** `functions["api/page.ts"].includeFiles` bundles `web/dist/_app.html` with the page function.

**Redirects (308 permanent):**

| Source | Condition | Destination |
| --- | --- | --- |
| `/` | Host `orbyn-recap.vercel.app` | `https://githubrecap.orbyn.dev/` |
| `/:path*` | Host `orbyn-recap.vercel.app` | `https://githubrecap.orbyn.dev/:path*` |
| `/_app`, `/_app.html` | — | `/` |

**Rewrites (evaluated in order after static files in `web/dist`):**

| Source | Destination | Purpose |
| --- | --- | --- |
| `/robots.txt` | `/api/robots` | Crawler policy |
| `/sitemap.xml` | `/api/sitemap` | Sitemap for `/`, `/about`, `/stats` |
| `/api/recap/:login` | `/api/recap` | Year recap JSON |
| `/api/avatar/:login` | `/api/avatar` | Same-origin GitHub avatar proxy |
| `/api/search` | `/api/search` | User search (listed ahead of catch-alls) |
| `/api/user/:login` | `/api/user` | User existence and join-year lookup |
| `/api/stats` | `/api/stats` | Public PostHog insight counts |
| `/api/:path*` | `/api/not-found` | JSON `404` for unknown `/api/*` routes |
| `/ingest/static/:path(.*)` | `https://us-assets.i.posthog.com/static/:path` | PostHog static assets proxy |
| `/ingest/array/:path(.*)` | `https://us-assets.i.posthog.com/array/:path` | PostHog array config proxy |
| `/ingest/:path(.*)` | `https://us.i.posthog.com/:path` | PostHog ingestion proxy |
| `/` and `/:path*` | `/api/page` | Dynamic HTML shell and SEO metadata |

`/api/health` is served directly from `api/health.ts` ahead of the `/api/:path*` catch-all rewrite.

**Response headers:** `vercel.json` defines no static `"headers"` block; cache and security headers are set in `lib/http.ts` and the route handlers:

| Route / outcome | `Cache-Control` | Extra headers |
| --- | --- | --- |
| `GET /api/health` (`200`) | `public, max-age=300` | `content-type: application/json; charset=utf-8` |
| `GET /api/recap/{login}` (`200`), `/robots.txt`, `/sitemap.xml` | `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` | JSON, plain text, or XML `content-type` |
| `GET /api/avatar/{login}` (`200`) | `public, max-age=86400, s-maxage=86400` | `x-content-type-options: nosniff`, image `content-type` |
| `GET /api/search` (`200`) | `public, max-age=300, s-maxage=3600` | `content-type: application/json; charset=utf-8` |
| `GET /api/user/{login}` (`200`) | `public, max-age=3600, s-maxage=86400` | `content-type: application/json; charset=utf-8` |
| `GET /api/stats` (`200`) | `public, max-age=300, s-maxage=900, stale-while-revalidate=86400` | `content-type: application/json; charset=utf-8` |
| `api/page.ts` (`200` found / `404` / GitHub fallback) | `public, max-age=0, s-maxage=3600, stale-while-revalidate=86400` / `public, max-age=0, s-maxage=600` / `no-store` | `content-type: text/html; charset=utf-8` |
| All API errors (`400`, `404`, `405`, `429`, `502`, `503`) | `no-store` | `allow: GET, HEAD` on `405` |

Rate limiting is not implemented in-process inside the stateless functions; it relies on Vercel Firewall rules on `/api/recap` and `/api/avatar` (see [architecture.md](architecture.md#rate-limiting)).

### Cloudflare DNS, SSL and caching (`githubrecap.orbyn.dev`)

The repository has no Cloudflare config files; DNS and edge rules for `githubrecap.orbyn.dev` are managed in the domain's Cloudflare zone:

- **DNS:** Point `githubrecap` (`githubrecap.orbyn.dev`) to Vercel using the CNAME target assigned in Vercel's Domain settings.
- **SSL/TLS:** If the record is proxied through Cloudflare (orange cloud), set SSL/TLS encryption mode to **Full (strict)** so Cloudflare verifies Vercel's certificate without redirect loops. Ensure `/.well-known/acme-challenge/*` remains reachable (or temporarily use DNS-only) when issuing or renewing Vercel certificates.
- **Caching and rewrites:**
  - Respect origin `Cache-Control` headers (`max-age=0` on HTML from `/api/page`, `no-store` on errors, `s-maxage` / `stale-while-revalidate` on API routes). Avoid "Cache Everything" page rules that ignore origin headers or strip query strings: `/api/recap/{login}?year=`, `/api/avatar/{login}?s=`, `/api/search?q=`, and `/{login}?year=` depend on query parameters.
  - Keep `/ingest/*` uncached and passed through to Vercel so PostHog event and script proxies work normally.
  - Keep Cloudflare features that alter HTML or inline scripts (such as Rocket Loader or Email Address Obfuscation) disabled if they interfere with module scripts, JSON-LD, or HTML responses.

### Self-hosting and Docker notes

**There is no `Dockerfile` or container configuration in this repository.** Orbyn Recap targets Vercel Functions and static hosting.

If you self-host in a container:

1. **Build stage (Node.js 24):** Run `npm ci` at the root and `cd web && npm ci && npm run build` to generate `web/dist/` (including `_app.html`, `about.html`, `stats.html`, and hashed assets).
2. **Runtime adapter:** There is no production Node HTTP server in-repo (`scripts/dev.ts` embeds Vite dev middleware and omits `/ingest/*` and static `web/dist` serving). A container image must run a Node 24 HTTP server or reverse proxy that:
   - Serves static assets from `web/dist/` first (mapping `/about` -> `about.html` and `/stats` -> `stats.html`, blocking direct `/_app` access by redirecting `/_app` and `/_app.html` to `/`).
   - Invokes the `fetch(request)` handlers in `api/*.ts` / `lib/handlers/*.ts` for `/api/*`, `/robots.txt`, `/sitemap.xml`, `/`, and unmatched paths (`api/page.ts`).
   - Makes `web/dist/_app.html` available on disk and sets `VERCEL=1` (or serves `/index.html` internally), because `lib/handlers/page.ts` reads `web/dist/_app.html` from disk only when `process.env.VERCEL` is truthy and otherwise fetches `${origin}/index.html`.
   - Sets `VERCEL_ENV=production` if the instance should be search-indexable.
   - Optionally proxies `/ingest/static/*`, `/ingest/array/*`, and `/ingest/*` to `https://us-assets.i.posthog.com` and `https://us.i.posthog.com`.

## Environment variables and secrets

All environment variables referenced in `api/`, `lib/`, `web/`, and `scripts/`:

| Variable | Scope | Required | Default | Purpose |
| --- | --- | --- | --- | --- |
| `GITHUB_TOKEN` | Server runtime (`lib/handlers/`) | Yes (for GitHub data) | None | GitHub API token (public access only) for GraphQL queries in `/api/recap`, `/api/user`, `/api/search`, and SSR metadata in `api/page.ts`. Never sent to the browser or avatar host. Without it, those endpoints return `503` and `/api/health` reports `github: false`. |
| `SITE_URL` | Build time & Server runtime (`lib/seo.ts`, `web/vite.config.ts`) | No | `https://githubrecap.orbyn.dev` | Canonical base URL used for `%SITE_URL%` substitution in static HTML and canonical/OG/sitemap URLs. |
| `PORT` | Local dev (`scripts/dev.ts`) | No | `8787` | Port for `npm run dev` on `127.0.0.1`. (Standalone `cd web && npm run dev` proxies `/api` to `http://127.0.0.1:8787`.) |
| `VERCEL` | Vercel platform runtime (`lib/handlers/page.ts`) | No (platform-set) | Unset | When truthy, `api/page.ts` reads `web/dist/_app.html` from disk instead of fetching `${origin}/index.html`. |
| `VERCEL_ENV` | Vercel platform runtime (`lib/handlers/page.ts`, `lib/handlers/site.ts`) | No (platform-set) | Unset | Must equal `"production"` to allow indexing (`index, follow` and `Allow: /` in `/robots.txt`); any other value marks pages `noindex, nofollow` and disallows crawling. |
| `VITE_POSTHOG_KEY` | Vite build / client (`web/src/data/analytics.ts`, `web/.env.production`) | No | None (set in `web/.env.production`) | Public PostHog project token. Without it, analytics calls are no-ops (and Vite dev mode logs a warning). Copy `web/.env.example` to `web/.env.local` to test locally. |
| `VITE_POSTHOG_HOST` | Vite build / client (`web/src/data/analytics.ts`, `web/.env.production`) | No | `/ingest` | PostHog API host passed to `posthog.init`; `/ingest` uses the same-origin proxy rewrites in `vercel.json`. |
| `PLAYWRIGHT_CORE`, `CHROMIUM` | Brand script (`web/scripts/brand.mjs`) | No | None | Only used when running `node scripts/brand.mjs --png` in `web/` to regenerate `web/public/brand/apple-touch-icon.png`. |

## Health checks and verification

### `GET /api/health`

Implemented in [api/health.ts](../api/health.ts) and [lib/handlers/health.ts](../lib/handlers/health.ts). Supports `GET` and `HEAD` (other methods return `405` with `Allow: GET, HEAD`).

- **Status:** `200`
- **Headers:** `content-type: application/json; charset=utf-8`, `cache-control: public, max-age=300`
- **Body:**

```json
{"ok":true,"github":true,"year":2026}
```

- `ok`: always `true` when the function responds.
- `github`: `true` if `GITHUB_TOKEN` is non-empty after trimming, `false` otherwise.
- `year`: current UTC year (`new Date().getUTCFullYear()`).

### Crawler and static endpoints

- **`GET /robots.txt`** ([api/robots.ts](../api/robots.ts), [lib/handlers/site.ts](../lib/handlers/site.ts)): `200`, `text/plain; charset=utf-8`. Returns `Allow: /` with `Sitemap: <SITE_URL>/sitemap.xml` when `VERCEL_ENV === "production"`, and `Disallow: /` otherwise.
- **`GET /sitemap.xml`** ([api/sitemap.ts](../api/sitemap.ts), [lib/handlers/site.ts](../lib/handlers/site.ts)): `200`, `application/xml; charset=utf-8`. Lists `/`, `/about`, and `/stats` under `SITE_URL`.

### Smoke commands

Against production (or replace `https://githubrecap.orbyn.dev` with `http://127.0.0.1:8787` locally):

```bash
curl -fsS https://githubrecap.orbyn.dev/api/health
curl -fsS https://githubrecap.orbyn.dev/robots.txt
curl -fsS https://githubrecap.orbyn.dev/sitemap.xml
curl -fsS -o /dev/null -w "%{http_code}\n" https://githubrecap.orbyn.dev/
curl -fsS -o /dev/null -w "%{http_code}\n" https://githubrecap.orbyn.dev/about
curl -s -o /dev/null -w "%{http_code}\n" https://githubrecap.orbyn.dev/api/unknown  # expects 404
```

To verify `GITHUB_TOKEN` works end-to-end against GitHub:

```bash
curl -fsS "https://githubrecap.orbyn.dev/api/user/octocat"
```
