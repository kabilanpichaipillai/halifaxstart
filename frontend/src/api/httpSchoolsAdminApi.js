import { ApiError } from './ApiError';

/*
 * Contract served by the FastAPI backend (#160). Every route needs an admin session cookie.
 *   GET   /api/v1/admin/schools              -> 200 [school], every school, active or not
 *   POST  /api/v1/admin/schools              {name, short_name, city, website, includes_transit_pass}
 *                                            -> 201 school; 409 repeated short name; 422 bad input
 *   PUT   /api/v1/admin/schools/{id}         same body (+ optional is_active) -> 200 school; 404
 *   PATCH /api/v1/admin/schools/{id}/active  {is_active} -> 200 school; 404
 *   school = {id, short_name, name, city, website, includes_transit_pass, is_active,
 *             updated_at, updated_by_email}
 */

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/schools${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  // Our own errors have a string detail; Pydantic's are a list, so they fall back to the default.
  const message = typeof data?.detail === 'string' ? data.detail : undefined;
  throw new ApiError(response.status, message);
}

/** Every school, active or not, for the admin list. */
export function listSchools() {
  return request('GET', '');
}

export function createSchool(data) {
  return request('POST', '', data);
}

export function updateSchool(id, data) {
  return request('PUT', `/${id}`, data);
}

export function setSchoolActive(id, isActive) {
  return request('PATCH', `/${id}/active`, { is_active: Boolean(isActive) });
}