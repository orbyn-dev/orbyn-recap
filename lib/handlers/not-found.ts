/** Anything under `/api` that no route claimed. */

import { notFound } from "../errors.js";
import { errorResponse } from "../http.js";

export function apiNotFound(_request?: Request): Promise<Response> {
  return Promise.resolve(errorResponse(notFound()));
}
