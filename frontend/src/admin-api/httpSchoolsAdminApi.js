import { sendJson } from '../api/request';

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

function request(method, path, body) {
  return sendJson(method, `/api/v1/admin/schools${path}`, body);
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