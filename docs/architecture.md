# Architecture

## Request flow

1. The browser asks `GET /api/recap/{login}?year=YYYY`. `GET /api/demo` returns a fixed sample.
2. The rate limit runs first, per client (a token bucket; IPv6 clients count by /64). Over the limit the answer is 429 with `Retry-After` and `Cache-Control: no-store`. The client is the connecting address, or with `TRUST_PROXY=1` the last `X-Forwarded-For` entry. Only `/api/recap` is limited.
3. The server checks the login (GitHub's rules) and the year (2008 to now), then looks in a 15-minute in-memory cache.
4. On a miss it joins the fetch already running for that login and year, or starts one. Concurrent requests share one result, success or error, and a client that disconnects does not cancel it. The fetch sends two GraphQL queries to `GITHUB_API_URL` in parallel: the year's contributions collection, and the user's stars, newest first, until they leave the year (at most 10 pages).
5. `recap::build` turns the raw data into the recap. It is pure and tested without the network. The result goes into the cache.
6. If GitHub fails or rate-limits and the cache holds an expired copy (kept up to 24 hours), the server serves that copy and logs a warning. That answer is cacheable for 30 seconds; an unknown user (404) is never answered from the cache.
7. Caching headers: successful answers carry `public, max-age=300`, stale answers `public, max-age=30`, every error `no-store`, so a CDN never keeps a 404 or an outage.
8. Everything else is the built site, with `index.html` as the fallback so `/{login}` works.

## Rules

- The token stays on the server; it is never logged or returned.
- Private repositories show as "Private repository" with no stars.
- A failed star lookup does not fail the recap; it counts 0.
- Languages are weighted: each repository's commits are split across its languages by code size.
- The server is a library (`app(config)` in `lib.rs`) plus a thin `main.rs`. `server/tests/` runs the real router against a fake GitHub on an ephemeral port.
- `web/src/api.ts` mirrors the JSON shape of `recap::Recap`. Change both together.

## Front end

- `main.ts`: routing (`/`, `/{login}`, `/sample`), the launcher and the loader.
- `story.ts`: the player. Segmented progress, tap sides or arrow keys, hold or Space to pause, Escape to leave. Each visit builds the scene fresh.
- `scenes.ts`, `summary.ts`: one function per scene. Each returns its DOM and a `play` that starts its motion.
- `anim.ts`: spring easing sampled into CSS `linear()`, letter rises, the odometer and count-ups.
- `fx/sky.ts`: the canvas background. Orbiting stars, a nebula tinted per scene, warp streaks between scenes, and spark bursts.

With reduced motion, movement becomes fades, bursts and streaks are off, and the story only moves when you ask.
