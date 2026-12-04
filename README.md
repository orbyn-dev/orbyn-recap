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

Open http://127.0.0.1:8787. Without a token, only the sample story at `/sample` works.

For front-end work, run the server as above and `npm run dev` in `web/`, then open http://localhost:5390.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GITHUB_TOKEN` | none | Token for the GitHub GraphQL API. In production, use one with public access only. |
| `PORT` | `8787` | Port to listen on |
| `BIND_ALL` | unset | `1` listens on every interface instead of 127.0.0.1 |
| `STATIC_DIR` | `../web/dist` | Built front end to serve |

## Layout

- `server/`: Rust (axum). Reads GitHub, builds the recap, serves the site. See [docs/architecture.md](docs/architecture.md).
- `web/`: Vite and TypeScript, no UI framework. All motion is our own.

## Licence

[PolyForm Strict 1.0.0](LICENSE). Contributions need the Orbyn contributor agreement; see [CONTRIBUTING.md](CONTRIBUTING.md).
