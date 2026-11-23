import { ApiError } from './ApiError';

/*
 * #64 (A4) contract served by the FastAPI backend. Every route needs an admin session cookie:
 * 401 signed out, 403 for a student.
 *   GET   /api/v1/admin/consulates              -> 200 [consulate], by country name, turned off
 *                                                  ones included
 *   POST  /api/v1/admin/consulates              {country_code, country_name, office_name, city,
 *                                                address, phone, email | null, official_url}
 *                                               -> 201 consulate, saved as verified;
 *                                                  409 the country already has one; 422 bad input
 *   PUT   /api/v1/admin/consulates/{id}         the same body without the country (it can't
 *                                                change), plus mark_verified (default false)
 *                                               -> 200 consulate; 404; 422
 *   PATCH /api/v1/admin/consulates/{id}/active  {is_active} -> 200 consulate; 404
 *   consulate = {id, country_code, country_name, office_name, city, address, phone, email,
 *                official_url, is_active, last_verified_at, updated_at, updated_by_email}
 *   The student Emergency page reads the same records, so a save shows there on its next load.
 */

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/consulates${path}`, {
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

/** Every consulate, shown to students or not, for the admin list. */
export function listConsulates() {
  return request('GET', '');
}

export function createConsulate(data) {
  return request('POST', '', data);
}

export function updateConsulate(id, data) {
  return request('PUT', `/${id}`, data);
}

export function setConsulateActive(id, isActive) {
  return request('PATCH', `/${id}/active`, { is_active: Boolean(isActive) });
}
