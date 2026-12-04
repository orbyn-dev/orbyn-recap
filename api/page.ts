import { page } from "../lib/handlers.js";

export default { fetch: (request: Request) => page(request) };
