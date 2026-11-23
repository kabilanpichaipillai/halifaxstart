import { ApiError } from './ApiError';

/*
 * Contract the FastAPI backend serves for the admin Tasks library (#58, #121). Every route needs
 * an admin cookie.
 *   GET   /api/v1/admin/tasks                  -> 200 [task] (active or not)
 *   POST  /api/v1/admin/tasks                  {slug?, ...fields} -> 201 task; 409 slug used; 422
 *   PUT   /api/v1/admin/tasks/{id}             {...fields} -> 200 task; 404; 422
 *   PATCH /api/v1/admin/tasks/{id}/active      {is_active} -> 200 task; 404
 *   POST  /api/v1/admin/tasks/{id}/verify      -> 200 task (stamps last_verified_at); 404
 *   fields = {title, short_description, full_description, category, priority_group,
 *     estimated_time_minutes, is_international_only, is_application, place_id, deadline_type,
 *     deadline_days_offset, fixed_deadline_date, required_documents, official_links, source_url,
 *     school_ids, prerequisite_ids}
 *   task = fields + {id, slug, last_verified_at, is_active, updated_at, updated_by_email}
 *   A 422 names the broken rule, e.g. "Dependency loop: sin → bank → sin". The slug is made
 *   from the title when left out and can't be changed afterwards. Tasks are turned off, never deleted.
 */

export const PRIORITY_GROUPS = [
  { value: 'do_now', label: 'Do now' },
  { value: 'do_soon', label: 'Do soon' },
  { value: 'explore', label: 'Explore' },
  { value: 'later', label: 'Later' },
];

export const CATEGORIES = [
  { value: 'settling_in', label: 'Settling in' },
  { value: 'legal_immigration', label: 'Legal and immigration' },
  { value: 'finance', label: 'Finance' },
  { value: 'health', label: 'Health' },
  { value: 'transit', label: 'Transit' },
  { value: 'housing', label: 'Housing' },
];

export const DEADLINE_TYPES = [
  { value: 'none', label: 'No deadline' },
  { value: 'arrival_relative', label: 'Days from arrival' },
  { value: 'fixed_date', label: 'A fixed date' },
];

export const MAX_DOCUMENTS = 15;
export const MAX_LINKS = 6;

/** A category's display name; an unknown code is shown as words ("work_permits" → "Work permits"). */
export function categoryLabel(value) {
  const known = CATEGORIES.find((c) => c.value === value)?.label;
  if (known) return known;
  const words = String(value).replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function groupLabel(value) {
  return PRIORITY_GROUPS.find((g) => g.value === value)?.label ?? value;
}

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/tasks${path}`, {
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

/** Every library task, for the admin list. */
export function listTasks() {
  return request('GET', '');
}

export function createTask(data) {
  return request('POST', '', data);
}

export function updateTask(id, data) {
  return request('PUT', `/${id}`, data);
}

export function setTaskActive(id, isActive) {
  return request('PATCH', `/${id}/active`, { is_active: isActive });
}

/** The admin has checked the task against its source. */
export function verifyTask(id) {
  return request('POST', `/${id}/verify`);
}
