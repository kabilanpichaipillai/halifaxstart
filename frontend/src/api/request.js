import { ApiError } from './ApiError';

/*
 * #179: the fetch wrapper every http*Api.js client shares (each used to have its own copy). It sends
 * the session cookies, reads the JSON reply and turns a failed reply into an ApiError.
 */

/** Our own errors have a string detail; Pydantic's are a list, so they get ApiError's default. */
export function detailMessage(data) {
  return typeof data?.detail === 'string' ? data.detail : undefined;
}

function defaultError(response, data) {
  return new ApiError(response.status, detailMessage(data));
}

/**
 * fetch(url, init) with the cookies. Resolves to the JSON reply (null when there is none); on a
 * failed reply, throws toError(response, data), an ApiError.
 */
export async function fetchJson(url, init = {}, toError = defaultError) {
  const response = await fetch(url, { credentials: 'include', ...init });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw toError(response, data);
}

/** fetchJson for a method and an optional body, which is sent as JSON. */
export function sendJson(method, url, body, toError = defaultError) {
  const init =
    body === undefined
      ? { method }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  return fetchJson(url, init, toError);
}
