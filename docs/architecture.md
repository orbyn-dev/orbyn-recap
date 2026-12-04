# Architecture

## Request flow

1. The browser asks `GET /api/recap/{login}?year=YYYY`. Any other path under `/api` answers 404 with `{"error": "Not found."}` and `no-store`; it never falls through to the site.
2. The rate limit runs first, per client (a token bucket; IPv6 clients count by /64). Over the limit the answer is 429 with `Retry-After` and `Cache-Control: no-store`. The client is the connecting address, or with `TRUST_PROXY=1` the last `X-Forwarded-For` entry (a port or brackets are accepted, and an IPv4-mapped IPv6 address counts as its IPv4 address). Only `/api/recap` is limited.
3. The server checks the login (GitHub's rules) and the year (2008 to now), then looks in a 15-minute in-memory cache. Without a GitHub token a miss answers 503 with "This server has no GitHub token."
4. On a miss it joins the fetch already running for that login and year, or starts one. Concurrent requests share one result, success or error, and a client that disconnects does not cancel it. The fetch sends two GraphQL queries to `GITHUB_API_URL` in parallel: the year's contributions collection, and the user's stars, newest first, until they leave the year (at most 10 pages).
5. `recap::build` turns the raw data into the recap. It is pure and tested without the network. The result goes into the cache.
6. If GitHub fails or rate-limits and the cache holds an expired copy (kept up to 24 hours), the server serves that copy and logs a warning. That answer is cacheable for 30 seconds; an unknown user (404) is never answered from the cache.
7. Caching headers: successful answers carry `public, max-age=300`, stale answers `public, max-age=30`, every error `no-store`, so a CDN never keeps a 404 or an outage.
8. Everything else is the built site, with `index.html` as the fallback so `/{login}` works.

## Profile pictures

`GET /api/avatar/{login}?s=<px>` serves a GitHub avatar from our own origin, so the canvas can read its pixels and the viewer's IP never reaches GitHub.

- The login follows the same rules as a recap. `s` is clamped to 32 to 512 and defaults to 256.
- The server fetches `{AVATAR_BASE_URL}/{login}.png?size={s}` (github.com by default: the documented avatar URL, 404 for an unknown login, redirecting to the CDN). It follows at most 2 redirects, gives up after 10 seconds and accepts only `image/png`, `image/jpeg`, `image/webp` and `image/gif` up to 1 MB. The client has no credentials, so the GitHub token never reaches it.
- Success carries the image's content type, `Cache-Control: public, max-age=86400` and `X-Content-Type-Options: nosniff`. No image: 404. Any upstream failure, including a wrong type, an oversize image or too many redirects: 502. Both are `no-store`.
- Images are cached in memory for 24 hours per login and size, capped at 32 MB in total, oldest out first. Concurrent requests for one key share one upstream fetch, the same mechanism as recaps (`flight.rs`). Failures are not cached.
- Pictures have their own rate-limit buckets, twice the recap allowance, so loading a story's pictures never spends the recap budget.

## Response shape

`recap::Recap` is the JSON of `/api/recap`. The rhythm fields:

- `weekdays` (7, Sunday first) and `months` (12, January first): contributions per weekday and per month. The busiest weekday and month are the ones with the most of these.
- `weekday_active_days` (7) and `month_active_days` (12): days with at least one contribution, in the same order. They come from the calendar. A quiet year is all zeros. Each array sums to `active_days`.

## Errors

Every error body is `{"error": "<message>"}`. A 400 also carries `"code"`, so a client can tell the causes apart: `invalid_login` (a login that breaks GitHub's rules, on recaps and avatars) or `invalid_year` (a year outside 2008 to now, on recaps). Other errors have no code; use the status.

## Rules

- The token stays on the server; it is never logged or returned.
- Private repositories show as "Private repository" with no stars.
- A failed star lookup does not fail the recap; it counts 0.
- Languages are weighted: each repository's commits are split across its languages by code size.
- The server is a library (`app(config)` in `lib.rs`) plus a thin `main.rs`. `server/tests/` runs the real router against a fake GitHub on an ephemeral port.
- `web/src/api.ts` mirrors the JSON shape of `recap::Recap`. Change both together.

## Front end

One centred stage (max 1120px). A single full-viewport canvas, `#field`, draws one square per day of the year; every scene is a layout of those same 366 cells.

- `main.ts`: routing (`/`, `/{login}`, `/{login}/card`, all with `?year=`), the centred landing with its hero calendar, the loader and the error states. `/compare/{a}/{b}` and `/compare/{a}/` go to `compare.ts`.
- `story.ts`: the player. Chrome is only the progress bar, pause and close. Tap sides or arrow keys, hold or Space to pause, Escape to leave. A scene the viewer is touching (the 3D year) is not auto-advanced.
- `scenes.ts`: one factory per scene, returning its DOM, the target layout, a `place` hook that recomputes labels on resize, and a `play`. Labels live in a fixed `.marks` layer at real cell coordinates.
- `field.ts`: the canvas. Per-cell springs over position, size, alpha, radius, rotation, 3D blend and column height, with a start delay by rank (capped at 600ms). It draws only while something moves, snaps to targets after a frame gap over 100ms or when the tab becomes visible, and snaps under reduced motion. The 3D view (yaw, pitch) has its own spring, a `snapYaw` to -30/0/30, and `pick`/`anchor` hit testing for the tooltip. Shaded isometric columns are drawn back to front on the 2D canvas.
- `scenes.ts` `fit()`: a field slot is measured at the room the words leave, then sized to what its layout draws (cell cap 28px, 14px on phones), so the words and the field centre as one block.
- `layouts.ts`: pure functions from the recap and a slot's box to targets: calendar, month grids (Hello), bars and weekday/month stacks, the portrait grid, repository runs, unit grids (Together), the sorted year (Persona), the loader line and the 3D depth columns. The geometry helpers are shared with the labels.
- `summary.ts`: the final page (`finalView`): the share studio plus the replay and restart links. The card page reuses it and reads `?t=&f=` (template, format).
- `studio.ts`: the share studio. A live canvas preview, six template tiles, four format chips, Share…, Save image, Copy image, Copy link, Post to X/LinkedIn/Bluesky/Threads (compose URLs; nothing is posted for you) and a panel compare form. Desktop: preview left, 320px panel right; phone: sticky bottom bar. While a studio is on show it sets `doc-scroll` on `<html>`, so the document scrolls (no inner scrollbars) and the preview stays sticky on desktop. The choice is kept in sessionStorage and mirrored into the URL.
- `poster/`: the poster, drawn on a 2D canvas in poster units. `spec.ts` (formats, templates), `data.ts` (stats and plain share text), `flow.ts` (block layout), `draw.ts` (calendar, bars, avatar), `langbar.ts`, `templates.ts` (one layout per template, taking the format), `compare.ts` (the pair layouts), `render.ts` (`paint` is the single drawing path for preview, thumbnails and PNG), `share.ts` (Web Share, clipboard, download, compose URLs). On screen the Calendar template leaves its calendar to the field's cells, placed over the reserved rect; the PNG always draws it.
- `ambient.ts`: the background of days behind every page. One fixed canvas, a still grid drawn once, and a wave, pointer lift, scene ring and faster loader wave drawn on top only while active (no rAF loop at idle; paused when the tab is hidden; reduced motion keeps the static grid). Pages tell it what is on show through `ambient.years/loading/scene`; per-theme alphas live in one table in the module. Elements marked `data-clear` (calendars and other dense day grids, plus a scene's `.mark` labels) get a clear area: no square is drawn inside them or within one pitch. Everything else keeps the grid at rest alpha, and waves skip it.
- `poster/logos.ts`: the four share marks as vendored Simple Icons path data (simple-icons 13.0.0, CC0).
- `avatar.ts`: `/api/avatar/{login}?s=` with a monogram fallback, and the 19x19 portrait levels used by Hello.
- `lang-rows.ts`: the labelled language rows shared by the story, compare and the poster. `depth-controls.ts`: the 3D year's drag, keys and tooltip for both players.
- `anim.ts`: motion tokens (`MOTION`), spring easing turned into CSS `linear()`, text rises, the odometer and count-ups.
- `theme.ts`, `tokens.css`, `style.css`: Light, Dark and Dim through `data-theme`. `tokens.css` is the house tokens; `themeButton()` is one 36px icon button cycling Light, Dark and Dim; it sits in the landing header and in the story, compare and card chrome before pause and close.
- `compare.ts`, `compare-scenes.ts`, `compare-layouts.ts`, `compare-data.ts`: `/compare/{a}/{b}`. Both recaps load in parallel into one field of two years (cells 0 to 365 are A, 366 to 731 are B; A is ink, B is `--hl`) with its own canvas. Its final page is the same studio with the Scorecard and Side by side templates. It uses the story player.
- `api.ts`, `icons.ts`: the JSON contract and client-side error copy by HTTP status; inline icons.

With reduced motion, movement becomes short fades, cells snap, and the story only moves when you ask.
