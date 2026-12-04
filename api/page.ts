import { page } from "../lib/handlers/page.js";

export default { fetch: (request: Request) => page(request) };
