import { sitemap } from "../lib/handlers.js";

export default { fetch: (request: Request) => sitemap(request) };
