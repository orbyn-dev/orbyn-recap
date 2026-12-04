import { robots } from "../lib/handlers/site.js";

export default { fetch: (request: Request) => robots(request) };
