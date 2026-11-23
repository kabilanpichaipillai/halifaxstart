import { ApiError } from './ApiError';

/*
 * Contract the FastAPI backend serves for the admin Emergency contacts (A10, #118/#162).
 * Every route needs an admin cookie (401 signed out, 403 for a student).
 *   GET   /api/v1/admin/emergency-contacts            -> 200 [row] (turned-off rows too, in the
 *                                                        page's section order, Halifax-wide first)
 *   POST  /api/v1/admin/emergency-contacts            {section, name, phone, school_id | null,
 *                                                        sort_order} -> 201 row, verified now; 422
 *   PUT   /api/v1/admin/emergency-contacts/{id}       same body + mark_verified -> 200 row; 404; 422
 *   PATCH /api/v1/admin/emergency-contacts/{id}/active {is_active} -> 200 row; 404
 *   row = {id, slug, section, name, phone, school_id, school_short_name, sort_order,
 *          last_verified_at, is_active, updated_at, updated_by_email}
 *   school_id null means every student sees the number (911, 811, ...). Plain Save keeps the
 *   verified date; "Save & Mark Verified" sends mark_verified: true. Numbers are turned off,
 *   never deleted. Every save shows on GET /api/v1/emergency at once.
 */

export const SECTIONS = [
  { value: 'emergency', label: 'Emergency' },
  { value: 'campus_security', label: 'Campus security' },
  { value: 'mental_health', label: 'Mental health' },
  { value: 'health', label: 'Health' },
  { value: 'police', label: 'Police (non-emergency)' },
];

export const MAX_NAME_LENGTH = 255;
export const MAX_PHONE_LENGTH = 30;
export const MIN_PHONE_DIGITS = 3;
export const MAX_SORT_ORDER = 10000;

// Digits with the usual separators, so the number can be tapped to dial (911, 811 and 988 are fine).
const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]*$/;

export function sectionLabel(value) {
  return SECTIONS.find((s) => s.value === value)?.label ?? value;
}

export function isDialable(phone) {
  const text = String(phone ?? '').trim();
  const digits = (text.match(/[0-9]/g) ?? []).length;
  return text.length <= MAX_PHONE_LENGTH && PHONE_PATTERN.test(text) && digits >= MIN_PHONE_DIGITS;
}

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/emergency-contacts${path}`, {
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

/** Every number, for the admin list. */
export function listContacts() {
  return request('GET', '');
}

/** data = {section, name, phone, school_id, sort_order}; a new number is saved as verified. */
export function createContact(data) {
  return request('POST', '', data);
}

/** data = {section, name, phone, school_id, sort_order, mark_verified}. */
export function updateContact(id, data) {
  return request('PUT', `/${id}`, data);
}

export function setContactActive(id, isActive) {
  return request('PATCH', `/${id}/active`, { is_active: isActive });
}
