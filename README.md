# Orbyn Recap

Your GitHub year as a short animated story. Type a username, watch ten scenes, save a poster.

Live at [githubrecap.orbyn.dev](https://githubrecap.orbyn.dev).

## What it shows

- Total contributions, with the year's calendar lighting up
- Your rhythm by weekday and by month
- Longest streak and busiest day
- Top languages by code size
- Pull requests, reviews, issues, stars given
- Top repositories
- A persona for the year, and a poster you can save as a PNG, with the stats you pick, the change on last year and milestone badges

Only public GitHub data is shown. Private repository names never leave the server. We keep no database of people or recaps: Vercel's CDN keeps a recap for up to an hour, and a stale one for up to a day while it refreshes. Visits and feature use are counted with PostHog, anonymously and without cookies; usernames are never recorded.

## Run it locally

You need Node 24 and a GitHub token.

```bash
npm ci
cd web && npm ci && cd ..
GITHUB_TOKEN=<token> npm run dev
```

Open http://127.0.0.1:8787. `npm run dev` serves the functions in `api/` and the Vite site together; set `PORT` to use another port. Without a token, the site shows the no-token error.

For front-end work only, `cd web && npm run dev` serves the site on http://localhost:5390 and proxies `/api` to the dev server above.

| Script | What it does |
| --- | --- |
| `npm run dev` | Functions and site together on port 8787 |
| `npm run typecheck` | Type-checks `api/`, `lib/`, `tests/` and `scripts/` |
| `npm test` | Runs the vitest suite |
| `npm run build` | Installs and builds the site into `web/dist` |

## Deploy on Vercel

The whole product is one Vercel project: the site is static and the API runs as Vercel Functions on Node.js.

- **Framework preset:** Other
- **Root directory:** the repository root
- **Build command and output directory:** set by `vercel.json` (`cd web && npm ci && npm run build`, `web/dist`)
- **Node.js version:** 24.x (from `engines` in `package.json`)
- **Environment variable:** `GITHUB_TOKEN`, set in the Vercel project settings (Settings, then Environment Variables) for Production and Preview. Use a token with public access only, mark it Sensitive, and redeploy after changing it. Never commit it.

See [docs/deployment.md](docs/deployment.md) for the full deployment, DNS, environment variable and verification guide.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GITHUB_TOKEN` | none | Token for the GitHub GraphQL API. Without it, `/api/recap` answers 503. |
| `PORT` | `8787` | Port for `npm run dev` only |

## Layout

- `api/`: the Vercel Functions (`recap`, `avatar`, `user`, `search`, `stats`, `page`, `robots`, `sitemap`, `health`, `not-found`). Each is a thin wrapper.
- `lib/`: the shared code: GitHub client, recap build, avatar fetch, validation and errors, with one handler file per endpoint in `lib/handlers/`. See [docs/architecture.md](docs/architecture.md).
- `web/`: Vite and TypeScript, no UI framework. All motion is our own. `web/src/` holds the three entries (`main.ts`, `about.ts`, `stats.ts`) and one folder per area: `app`, `data`, `field`, `story`, `compare`, `game`, `share`, `ui`, `styles`.
- `tests/`: vitest, against the handlers with a fake GitHub.

## Docs

- [docs/architecture.md](docs/architecture.md): API routes, caching, front-end layout and code map
- [docs/deployment.md](docs/deployment.md): local dev, Vercel configuration, Cloudflare DNS, environment variables and verification
- [docs/design.md](docs/design.md): visual, motion, sharing and SEO design record
- [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc): product-line setup and architecture hub
- [orbyn-designs](https://github.com/orbyn-dev/orbyn-designs): open-source design library for contributors

## Licence

[PolyForm Strict 1.0.0](LICENSE). Contributions need the Orbyn contributor agreement; see [CONTRIBUTING.md](CONTRIBUTING.md).
