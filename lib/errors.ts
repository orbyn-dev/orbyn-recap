/** Every error body is `{ error, code? }`. `code` only tells the two 400s apart. */
export class ApiError {
  constructor(
    readonly status: number,
    readonly message: string,
    readonly code?: "invalid_login" | "invalid_year" | "user_not_found" | "is_organization" | "invalid_query",
  ) {}
}

export const invalidLogin = () => new ApiError(400, "That isn't a valid GitHub username.", "invalid_login");
export const invalidYear = (first: number, now: number) =>
  new ApiError(400, `Pick a year from ${first} to ${now}.`, "invalid_year");
export const invalidQuery = () => new ApiError(400, "Type 2 to 64 characters to search.", "invalid_query");
export const notFound = () => new ApiError(404, "Not found.");
export const methodNotAllowed = () => new ApiError(405, "Method not allowed.");
export const userNotFound = () => new ApiError(404, "We couldn't find that GitHub user.", "user_not_found");
export const isOrganization = () => new ApiError(404, "That's an organization. Use a person's username.", "is_organization");
export const githubRateLimited = () =>
  new ApiError(429, "GitHub is asking us to slow down. Try again in a few minutes.");
export const githubDown = () => new ApiError(502, "GitHub didn't answer. Try again shortly.");
export const noToken = () => new ApiError(503, "This server has no GitHub token.");
export const noPicture = () => new ApiError(404, "No profile picture.");
export const pictureFailed = () => new ApiError(502, "GitHub didn't send the picture. Try again shortly.");
