# Architecture

## Request flow

1. The browser asks `GET /api/recap/{login}?year=YYYY`. `GET /api/demo` returns a fixed sample.
2. The server checks the login (GitHub's rules) and the year (2008 to now), then looks in a 15-minute in-memory cache.
3. On a miss it sends two GraphQL queries in parallel: the year's contributions collection, and the user's stars, newest first, until they leave the year (at most 10 pages).
4. `recap::build` turns the raw data into the recap. It is pure and tested without the network.
5. Everything else is the built site, with `index.html` as the fallback so `/{login}` works.

## Rules

- The token stays on the server; it is never logged or returned.
- Private repositories show as "Private repository" with no stars.
- A failed star lookup does not fail the recap; it counts 0.
- Languages are weighted: each repository's commits are split across its languages by code size.
- `web/src/api.ts` mirrors the JSON shape of `recap::Recap`. Change both together.

## Front end

- `main.ts`: routing (`/`, `/{login}`, `/sample`), the launcher and the loader.
- `story.ts`: the player. Segmented progress, tap sides or arrow keys, hold or Space to pause, Escape to leave. Each visit builds the scene fresh.
- `scenes.ts`, `summary.ts`: one function per scene. Each returns its DOM and a `play` that starts its motion.
- `anim.ts`: spring easing sampled into CSS `linear()`, letter rises, the odometer and count-ups.
- `fx/sky.ts`: the canvas background. Orbiting stars, a nebula tinted per scene, warp streaks between scenes, and spark bursts.

With reduced motion, movement becomes fades, bursts and streaks are off, and the story only moves when you ask.
