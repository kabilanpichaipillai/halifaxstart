/*
 * #180: the HTTP status codes the client and the in-browser mocks use, by name, instead of bare
 * numbers (as the backend uses httpx.codes). Not named http*.js: src/api/http[A-Z]* files are API
 * clients, which screens must reach through src/api/index.js.
 */
export const BAD_REQUEST = 400;
export const UNAUTHORIZED = 401;
export const FORBIDDEN = 403;
export const NOT_FOUND = 404;
export const CONFLICT = 409;
export const UNPROCESSABLE = 422;
export const TOO_MANY_REQUESTS = 429;
