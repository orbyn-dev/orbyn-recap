# Orbyn Recap

Your GitHub year as a short animated story. Type a username, watch ten scenes, save a poster.

Being built; nothing has launched.

## What it shows

- Total contributions, with the year's calendar lighting up
- Your rhythm by weekday and by month
- Longest streak and busiest day
- Languages as a small solar system
- Pull requests, reviews, issues, stars given
- Top repositories
- A persona for the year, and a poster you can save as a PNG

Only public GitHub data is shown. Private repository names never leave the server, and nothing is stored beyond a 15-minute in-memory cache.

## Run it

You need Rust (stable), Node 24 and a GitHub token.

```bash
cd web && npm ci && npm run build
```

```bash
cd server && GITHUB_TOKEN=<token> cargo run
```

Open http://127.0.0.1:8787. Without a token the server cannot read GitHub, and every story shows an error.

For front-end work, run the server as above and `npm run dev` in `web/`, then open http://localhost:5390.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GITHUB_TOKEN` | none | Token for the GitHub GraphQL API. In production, use one with public access only. |
| `GITHUB_API_URL` | `https://api.github.com/graphql` | GraphQL endpoint. Point it at a fake for tests. |
| `AVATAR_BASE_URL` | `https://github.com` | Where profile pictures come from: `{url}/{login}.png?size={px}`. Point it at a fake for tests. |
| `PORT` | `8787` | Port to listen on |
| `BIND_ALL` | unset | `1` listens on every interface instead of 127.0.0.1 |
| `STATIC_DIR` | `../web/dist` | Built front end to serve |
| `CACHE_TTL_SECS` | `900` | How long a recap is served without asking GitHub again. An older copy is still served for up to 24 hours if GitHub fails. |
| `RATE_LIMIT_BURST` | `20` | Recap requests one client may send at once. `0` turns the limit off. |
| `RATE_LIMIT_PER_MINUTE` | `30` | Recap requests a client earns back each minute. Over the limit, `/api/recap` answers 429 with `Retry-After`. |
| `TRUST_PROXY` | unset | `1` reads the client address from the last `X-Forwarded-For` entry. Set it only behind a proxy that adds that header; otherwise anyone can fake it. |

## Docker

```bash
docker build -t orbyn-recap .
docker run --rm -p 8787:8787 -e GITHUB_TOKEN=<token> orbyn-recap
```

The image builds the site with Node 24 and the server with Rust stable, then runs the server as a non-root user with `BIND_ALL=1` and `STATIC_DIR` set to the built site. Behind a reverse proxy, also pass `-e TRUST_PROXY=1`.

## Layout

- `server/`: Rust (axum). Reads GitHub, builds the recap, serves the site. See [docs/architecture.md](docs/architecture.md).
- `web/`: Vite and TypeScript, no UI framework. All motion is our own.

## Licence

[PolyForm Strict 1.0.0](LICENSE). Contributions need the Orbyn contributor agreement; see [CONTRIBUTING.md](CONTRIBUTING.md).
