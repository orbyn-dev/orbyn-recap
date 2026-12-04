/** `robots.txt` and `sitemap.xml`. */

import { CACHE } from "../http.js";
import * as seo from "../seo.js";

export function robots(_request?: Request): Response {
  return new Response(seo.robotsTxt(process.env.VERCEL_ENV === "production"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": CACHE.recap } });
}

export function sitemap(_request?: Request): Response {
  return new Response(seo.sitemapXml(), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": CACHE.recap } });
}
