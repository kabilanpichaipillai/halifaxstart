import { ApiError } from './ApiError';

/*
 * Contract the FastAPI backend will serve for Organisations (#50). Every route needs an admin cookie.
 *   GET  /api/v1/admin/organisations               -> 200 [organisation]
 *   POST /api/v1/admin/organisations               {name, school_id, type, is_verified}
 *                                                  -> 201 organisation; 409 same name at that school; 422
 *   PUT  /api/v1/admin/organisations/{id}          same body -> 200 organisation; 404
 *   POST /api/v1/admin/organisations/{id}/invites  {email}
 *                                                  -> 201 {email, invite_url, expires_at}; 404; 422
 *        invite_url is the full link (the site address + /signup?invite=...); the backend also
 *        emails it to the invited person.
 *   organisation = {id, name, school_id, school_name, type, is_verified, updated_at, updated_by_email}
 *   type = student_union | international_office | other
 *   The invite link is valid for 7 days; only an admin session can set is_verified.
 */

export const ORG_TYPES = [
  { value: 'student_union', label: 'Student union' },
  { value: 'international_office', label: 'International office' },
  { value: 'other', label: 'Other' },
];

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/organisations${path}`, {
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

/** Every organisation, for the admin list. */
export function listOrganisations() {
  return request('GET', '');
}

export function createOrganisation(data) {
  return request('POST', '', data);
}

export function updateOrganisation(id, data) {
  return request('PUT', `/${id}`, data);
}

/** A sign-up link tied to the organisation, valid for seven days. */
export function createInvite(id, email) {
  return request('POST', `/${id}/invites`, { email });
}
