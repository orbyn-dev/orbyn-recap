/**
 * Local stand-in for Vercel: runs the functions in `api/` and the Vite site together on one port
 * (8787, or PORT). It mirrors the rewrites in vercel.json. Run with `npm run dev`; set GITHUB_TOKEN to read real data.
 */

import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { createServer as createVite } from "vite";
import avatar from "../api/avatar.js";
import health from "../api/health.js";
import notFound from "../api/not-found.js";
import page from "../api/page.js";
import robots from "../api/robots.js";
import sitemap from "../api/sitemap.js";
import recap from "../api/recap.js";
import search from "../api/search.js";
import stats from "../api/stats.js";
import user from "../api/user.js";

type Fn = { fetch: (request: Request) => Response | Promise<Response> };

const LOGIN = "[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}";
const PAGE = new RegExp(`^/(?:compare/${LOGIN}/${LOGIN}|${LOGIN}(?:/card)?)/?$`);

function route(pathname: string): Fn | null {
  if (pathname === "/robots.txt") return robots;
  if (pathname === "/sitemap.xml") return sitemap;
  // The home page and a person's or a pair's page, as the page function serves them in production (Vite serves everything else).
  if (pathname === "/" || (PAGE.test(pathname) && pathname !== "/about" && pathname !== "/stats")) return page;
  if (pathname === "/api/health") return health;
  if (/^\/api\/recap\/[^/]+\/?$/.test(pathname)) return recap;
  if (pathname === "/api/search") return search;
  if (pathname === "/api/stats") return stats;
  if (/^\/api\/user\/[^/]+\/?$/.test(pathname)) return user;
  if (/^\/api\/avatar\/[^/]+\/?$/.test(pathname)) return avatar;
  if (pathname === "/api" || pathname.startsWith("/api/")) return notFound;
  return null;
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body as never).pipe(res);
  else res.end();
}

const vite = await createVite({ root: "web", server: { middlewareMode: true }, appType: "spa" });
const port = Number(process.env.PORT) || 8787;

createHttpServer((req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const fn = route(url.pathname);
  if (!fn) return vite.middlewares(req, res);
  const request = new Request(url, { method: req.method, headers: req.headers as Record<string, string> });
  Promise.resolve(fn.fetch(request))
    .then((response) => send(res, response))
    .catch(() => {
      res.writeHead(500, { "content-type": "application/json" }).end('{"error":"Something went wrong."}');
    });
}).listen(port, "127.0.0.1", () => {
  console.log(`Orbyn Recap on http://127.0.0.1:${port}`);
  if (!process.env.GITHUB_TOKEN) console.warn("GITHUB_TOKEN is not set: every recap request answers 503");
});
