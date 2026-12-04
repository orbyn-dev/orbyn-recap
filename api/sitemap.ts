import { sitemap } from "../lib/handlers/site.js";

export default { fetch: (request: Request) => sitemap(request) };
