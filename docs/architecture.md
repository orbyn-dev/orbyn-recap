# Architecture

Product-line setup and shared architecture live in [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc); deployment and environment setup live in [deployment.md](deployment.md); the visual and motion specs live in [design.md](design.md) and the open-source design library in [orbyn-designs](https://github.com/orbyn-dev/orbyn-designs).

## Request flow

The API is Node.js Vercel Functions: one file per route in `api/`, each a thin wrapper that exports a web-standard `fetch` handler from its file in `lib/handlers/`. `vercel.json` keeps the public URLs:

| URL | Function | Rewrite |
| --- | --- | --- |
| `GET /api/recap/{login}?year=YYYY` | `api/recap.ts` | `/api/recap/:login` to `/api/recap` (the login arrives as `?login=`) |
| `GET /api/avatar/{login}?s=PX` | `api/avatar.ts` | `/api/avatar/:login` to `/api/avatar` |
| `GET /api/user/{login}` | `api/user.ts` | `/api/user/:login` to `/api/user` |
| `GET /api/search?q=` | `api/search.ts` | none needed (the file route); listed in `vercel.json` ahead of the catch-all |
| `GET /api/health` | `api/health.ts` | none (the file route) |
| `GET /api/stats` | `api/stats.ts` | `/api/stats` (the public numbers on /stats, read from four publicly shared PostHog insights) |
| any other `/api/*` | `api/not-found.ts` | `/api/:path*` to `/api/not-found` |
| `/robots.txt`, `/sitemap.xml` | `api/robots.ts`, `api/sitemap.ts` | to `/api/robots`, `/api/sitemap` |
| `/`, `/{login}`, `/{login}/card`, `/compare/{a}/{b}`, any other path | `api/page.ts` | `/` and `/:path*` to `/api/page`, after static files |

Rewrites run in order and the file system comes first, so built assets and `/about` are served as files. The build renames the home page to `_app.html`, so `/` has no static file and the page function serves it with this year's title; it reads `_app.html` as the template for every page (`includeFiles`), and `/_app` redirects home. `/:path*` doesn't match the bare root, so `/` has its own rewrite.

1. A recap request checks the login (GitHub's rules) and the year (2008 to now; absent means this year). A bad login answers 400 `invalid_login`, a bad year 400 `invalid_year`. Without `GITHUB_TOKEN` it answers 503 "This server has no GitHub token."
2. It sends two GraphQL queries to GitHub in parallel: the year's contributions collection, and the user's stars, newest first, until they leave the year (at most 10 pages). A user GitHub does not know is a 404, a rate limit a 429, any other failure a 502.
3. `build` in `lib/recap.ts` turns the raw data into the recap. It is pure and tested without the network.
4. An avatar request checks the login, clamps `s` to 32 to 512 (default 256) and fetches `https://github.com/{login}.png?size={s}`, the documented avatar URL. It follows at most 2 redirects (https only), gives up after 10 seconds, accepts only `image/png`, `image/jpeg`, `image/webp` and `image/gif`, and rejects more than 1 MB, counted as the bytes arrive. No credentials are sent on any hop, so the GitHub token never reaches the avatar host. No picture is a 404 and any other failure a 502.
5. Any method other than GET or HEAD answers 405.

## Caching

Functions keep no state between requests, so caching is the CDN's job, set by response headers:

| Response | `Cache-Control` |
| --- | --- |
| recap 200 | `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` |
| avatar 200 | `public, max-age=86400, s-maxage=86400` |
| health 200 | `public, max-age=300` |
| every error | `no-store` |

`s-maxage` is the CDN's freshness; `stale-while-revalidate` lets it serve the old recap while it fetches a new one in the background, which also covers a GitHub outage for a recap seen in the last day. Errors are never cached, so a 404 for a brand-new account or an outage clears at once.

## Checking and searching people

`GET /api/user/{login}` makes one GraphQL `repositoryOwner(login)` lookup (`__typename`, and on a User `login`, `name`, `createdAt`):

| Result | Status and body | `Cache-Control` |
| --- | --- | --- |
| a person | 200 `{login, name, created_year}`; `login` is GitHub's casing, `name` can be null, `created_year` is the year the account was created (UTC) | `public, max-age=3600, s-maxage=86400` |
| no such owner | 404 `code: "user_not_found"`, "We couldn't find that GitHub user." | `no-store` |
| an organization | 404 `code: "is_organization"`, "That's an organization. Use a person's username." | `no-store` |
| invalid login | 400 `code: "invalid_login"` | `no-store` |
| no token | 503 | `no-store` |

`/api/recap/{login}` returns the same two 404 codes. The recap query reads `user(login)`, which reports an organization as not found, so when it finds nothing the handler makes the `repositoryOwner` lookup to tell an organization from an unknown name. That extra call happens only on the failure path.

`GET /api/search?q=` runs one GraphQL `search(query, type: USER, first: 8)` and returns `{results: [{login, name}]}`: people only (organizations dropped), at most 6, in GitHub's order, `name` null when unset. `q` is trimmed and must be 2 to 64 characters, else 400 `invalid_query`. It is cached `public, max-age=300, s-maxage=3600`; errors are `no-store`; no token is 503.

## Rate limiting

The functions have no limiter: a per-instance counter would not hold across instances. The control is Vercel Firewall rate limiting on `/api/recap` and `/api/avatar`. It is not configured yet.

## Errors

Every error body is `{"error": "<message>"}`. An error can also carry `"code"`, so a client can tell causes apart: `invalid_login` (a login that breaks GitHub's rules, on recaps, avatars and user checks), `invalid_year` (a year outside 2008 to now), `invalid_query` (a search text outside 2 to 64 characters), `user_not_found` or `is_organization` (both 404, on recaps and user checks). Other errors have no code; use the status.

## Response shape

`Recap` in `lib/recap.ts` is the JSON of `/api/recap`. The rhythm fields:

- `weekdays` (7, Sunday first) and `months` (12, January first): contributions per weekday and per month. The busiest weekday and month are the ones with the most of these.
- `previous`: `{ year, contributions, through }`, last year's contributions over the same dates. `through` is `"MM-DD"` while the year is still running (the year before is cut at today's date), else null. The whole field is null when that lookup fails; it costs one extra GraphQL request.
- `stars_earned`: stars on the person's own public, non-fork repositories, all time (their 100 most-starred). Null when that lookup fails. There is no per-year figure: GitHub does not show when stars were given on other people's repositories.
- `stars_worked_on`: stars on every public, non-fork repository the person owns, belongs to through an organization, or collaborates on (the 100 most-starred). Fetched in the same request as `stars_earned`; null when it fails. One famous repository can dominate it, so the poster labels it "repos you work on".
- `weekday_active_days` (7) and `month_active_days` (12): days with at least one contribution, in the same order. They come from the calendar. A quiet year is all zeros. Each array sums to `active_days`.
- `achievements` (optional): `[{ slug, name, tier }]`, public GitHub profile achievements parsed from `https://github.com/{login}?tab=achievements` without sending `GITHUB_TOKEN`. Omitted when empty or when the lookup fails.

## Rules

- The token is read from `GITHUB_TOKEN` in the environment. It is sent only to `api.github.com`, never logged and never returned, and error messages carry no URLs.
- Private repositories show as "Private repository" with no stars.
- A failed star lookup does not fail the recap; it counts 0.
- Languages are weighted: each repository's commits are split across its languages by code size.
- `web/src/data/api.ts` mirrors the JSON shape of `Recap`. Change both together.
- Tests are vitest, black-box against the handlers with a mocked `fetch` standing in for GitHub (`tests/`).

## Sources

Checked on 4 December 2026, from Vercel's documentation:

- Node.js functions and the `fetch` web-standard export: https://vercel.com/docs/functions/runtimes/node-js and https://vercel.com/docs/functions/functions-api-reference
- Node.js versions (`engines.node` `24.x`): https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- `vercel.json` (`buildCommand`, `outputDirectory`, `rewrites`, `framework`): https://vercel.com/docs/project-configuration/vercel-json and https://vercel.com/docs/routing/rewrites
- Cache-Control on function responses (`s-maxage`, `stale-while-revalidate`): https://vercel.com/docs/caching/cache-control-headers
- Environment variables: https://vercel.com/docs/environment-variables

Pinned dev dependencies (no runtime dependencies): typescript 7.0.2, vitest 5.1.2, tsx 4.23.15, vite 8.4.1, @types/node 24.19.4 (npm registry, 4 December 2026).

## Front end

One centred stage (max 1120px). A single full-viewport canvas, `#field`, draws one square per day of the year; every scene is a layout of those same 366 cells.

- `app/router.ts`, `app/landing.ts`, `app/loading.ts`: routing (`/`, `/{login}`, `/{login}/card`, all with `?year=`), the centred landing with its hero calendar, the loader and the error states. `/compare/{a}/{b}` and `/compare/{a}/` go to `compare/compare.ts`.
- `story/player.ts`: the player (`story/story.ts` starts a person's story). Chrome is only the progress bar, pause and close. Tap sides or arrow keys, hold or Space to pause, Escape to leave. A scene the viewer is touching (the 3D year) is not auto-advanced.
- `story/scenes/`: one factory per scene, one file each, returning its DOM, the target layout, a `place` hook that recomputes labels on resize, and a `play`. Labels live in a fixed `.marks` layer at real cell coordinates.
- `field/field.ts`: the canvas. Per-cell springs over position, size, alpha, radius, rotation, 3D blend and column height, with a start delay by rank (capped at 600ms). It draws only while something moves, snaps to targets after a frame gap over 100ms or when the tab becomes visible, and snaps under reduced motion. The 3D view (yaw, pitch) has its own spring, a `snapYaw` to -30/0/30, and `pick`/`anchor` hit testing for the tooltip. Shaded isometric columns are drawn back to front on the 2D canvas.
- `story/scenes/parts.ts` `fit()`: a field slot is measured at the room the words leave, then sized to what its layout draws (cell cap 28px, 14px on phones), so the words and the field centre as one block.
- `field/layouts/`: pure functions from the recap and a slot's box to targets: calendar, month grids (Hello), bars and weekday/month stacks, the portrait grid, repository runs, unit grids (Together), the sorted year (Persona), the loader line and the 3D depth columns. The geometry helpers are shared with the labels.
- `story/summary.ts`: the final page (`finalView`): the share studio plus the replay and restart links. The card page reuses it and reads `?t=&f=` (template, format).
- `share/studio.ts`: the share studio. A live canvas preview, six template tiles, four format chips, Share…, Save image, Copy image, Copy link, Post to X/LinkedIn/Bluesky/Threads (compose URLs; nothing is posted for you) and a panel compare form. Desktop: preview left, 320px panel right; phone: sticky bottom bar. While a studio is on show it sets `doc-scroll` on `<html>`, so the document scrolls (no inner scrollbars) and the preview stays sticky on desktop. The choice is kept in sessionStorage and mirrored into the URL.
- `share/poster/`: the poster, drawn on a 2D canvas in poster units. `spec.ts` (formats, templates), `data.ts` (stats and plain share text), `flow.ts` (block layout), `draw.ts` (calendar, bars, avatar), `langbar.ts`, `templates.ts` (one layout per template, taking the format), `compare.ts` (the pair layouts), `render.ts` (`paint` is the single drawing path for preview, thumbnails and PNG), `share.ts` (Web Share, clipboard, download, compose URLs). On screen the Calendar template leaves its calendar to the field's cells, placed over the reserved rect; the PNG always draws it.
- `field/ambient.ts`: the background of days behind every page. One fixed canvas, a still grid drawn once, and a wave, pointer lift, scene ring and faster loader wave drawn on top only while active (no rAF loop at idle; paused when the tab is hidden; reduced motion keeps the static grid). Pages tell it what is on show through `ambient.years/loading/scene`; per-theme alphas live in one table in the module. Elements marked `data-clear` (calendars and other dense day grids, plus a scene's `.mark` labels) get a clear area: no square is drawn inside them or within one pitch. Everything else keeps the grid at rest alpha, and waves skip it.
- `share/poster/logos.ts`: the four share marks as vendored Simple Icons path data (simple-icons 13.0.0, CC0).
- `ui/avatar.ts`: `/api/avatar/{login}?s=` with a monogram fallback, and the 19x19 portrait levels used by Hello.
- `field/lang-rows.ts`: the labelled language rows shared by the story, compare and the poster. `field/depth-controls.ts`: the 3D year's drag, keys and tooltip for both players.
- `ui/anim.ts`: motion tokens (`MOTION`), spring easing turned into CSS `linear()`, text rises, the odometer and count-ups.
- `ui/theme.ts`, `styles/tokens.css`, `styles/base.css`: Light, Dark and Dim through `data-theme`. `tokens.css` is the house tokens; `themeButton()` is one 36px icon button cycling Light, Dark and Dim; it sits in the landing header and in the story, compare and card chrome before pause and close.
- `compare/compare.ts`, `compare/compare-scenes.ts`, `field/compare-layouts.ts`, `data/compare-data.ts`: `/compare/{a}/{b}`. Both recaps load in parallel into one field of two years (cells 0 to 365 are A, 366 to 731 are B; A is ink, B is `--hl`) with its own canvas. Its final page is the same studio with the Scorecard and Side by side templates. It uses the story player.
- `data/analytics.ts`, `data/analytics-sanitize.ts`: PostHog, loaded late through the `/ingest` proxy, with every event stripped of usernames first. See [design.md](design.md#analytics).
- `data/api.ts`, `ui/icons.ts`: the JSON contract and client-side error copy by HTTP status; inline icons.

With reduced motion, movement becomes short fades, cells snap, and the story only moves when you ask.

## Code map

Code is grouped by what it does, so you can find a feature by its folder. Entry points stay at the top of `web/src`; everything else lives in an area folder. Each folder opens with a one-line comment in its main file saying what it owns.

```
api/                  one thin file per Vercel Function, each calling its handler in lib/handlers/
lib/
  handlers/           one file per endpoint: recap, search, user, avatar, health, stats, page, site (robots and sitemap), not-found;
                      shared.ts holds guarded(), loginOf(), the year and GitHub-failure helpers
  github.ts           GitHub GraphQL and REST calls
  recap.ts            raw GitHub data to the recap (pure)
  seo.ts              head tags, first text, robots and sitemap (pure)
  avatar.ts errors.ts http.ts validate.ts
web/src/
  main.ts             entry for index.html: theme, fields, keyboard mode, router start
  about.ts            entry for about.html
  stats.ts            entry for stats.html: the public numbers from /api/stats
  app/                the page shell: router.ts (routes, URLs, titles, go), landing.ts, loading.ts (loader and errors),
                      card.ts, follow.ts, keyboard.ts, nav.ts (nav and footer)
  data/               api.ts, compare-data.ts, analytics.ts, analytics-sanitize.ts: the JSON contract, client error copy and PostHog analytics
  field/              the canvases of day cells: field.ts, ambient.ts, depth-controls.ts, lang-rows.ts,
                      layouts/ (geometry.ts, calendar.ts, months.ts, bars.ts, grids.ts, depth.ts, index.ts) and compare-layouts.ts
  story/              player.ts (playScenes and its private fitScene), story.ts (playStory), summary.ts, survey.ts,
                      scenes/ (one file per scene, parts.ts for slot, fit, marks and shared text, index.ts for the list)
  compare/            compare.ts, compare-scenes.ts
  game/               guess.ts (cards and flow), guess-score.ts (pure rules)
  share/              studio.ts and poster/
  ui/                 anim.ts, icons.ts, avatar.ts, people.ts, theme.ts, mark.ts: pieces any page uses
  styles/             tokens.css, base.css (type, links, buttons, inputs), app.css (nav, landing, footer, keyboard mode),
                      story.css (chrome, scenes, fit), game.css, share.css, about.css, stats.css, compare.css
tests/                black-box tests of the handlers and the pure modules
```

Rules: a folder imports from `ui/`, `data/` and `field/` freely. `story/`, `compare/`, `game/` and `share/` never import from `app/`. Only `app/` knows about routes. No barrel files except `field/layouts/index.ts` and `story/scenes/index.ts`, which keep their callers' imports short.
