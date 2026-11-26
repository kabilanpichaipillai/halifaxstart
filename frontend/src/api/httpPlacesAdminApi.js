import { ApiError } from './ApiError';

/*
 * #56 (A2) contract served by the FastAPI backend. Every route needs an admin session cookie:
 * 401 signed out, 403 for a student.
 *   GET   /api/v1/admin/places              -> 200 [place], by name, turned off ones included
 *   POST  /api/v1/admin/places              {name, type, address, phone | null, website | null,
 *                                            operating_hours, holiday_closures,
 *                                            typical_wait_minutes | null, school_ids, notes | null}
 *                                           -> 201 place, saved as verified;
 *                                              409 the name and address are already listed;
 *                                              422 bad input
 *   PUT   /api/v1/admin/places/{id}         the same body plus mark_verified (default false)
 *                                           -> 200 place; 404 "Place not found"; 409; 422
 *   PATCH /api/v1/admin/places/{id}/active  {is_active} -> 200 place; 404
 *   place = {id, slug, name, type, address, phone, website, operating_hours, holiday_closures,
 *            typical_wait_minutes, school_ids, notes, last_verified_at, is_active, updated_at,
 *            updated_by_email}
 *   operating_hours = {mon: [{opens: "08:30", closes: "16:00"}], ..., sun: []} in Halifax time;
 *   an empty list is closed. holiday_closures = [{date: "2026-12-25", name: "Christmas Day"}].
 *   type is one of the ten codes in validation/place.js. No school ids means every school.
 *   Places are turned off, never deleted: tasks keep a link to a turned off place, but a task
 *   cannot be newly linked to one (422 "The place is turned off").
 */

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/places${path}`, {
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

/** Every place, active or not, for the admin list. */
export function listPlaces() {
  return request('GET', '');
}

export function createPlace(data) {
  return request('POST', '', data);
}

export function updatePlace(id, data) {
  return request('PUT', `/${id}`, data);
}

export function setPlaceActive(id, isActive) {
  return request('PATCH', `/${id}/active`, { is_active: Boolean(isActive) });
}
