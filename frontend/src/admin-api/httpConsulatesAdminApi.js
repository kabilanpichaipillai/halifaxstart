import { sendJson } from '../api/request';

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

function request(method, path, body) {
  return sendJson(method, `/api/v1/admin/consulates${path}`, body);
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
