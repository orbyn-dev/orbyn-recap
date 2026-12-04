import { robots } from "../lib/handlers.js";

export default { fetch: (request: Request) => robots(request) };
