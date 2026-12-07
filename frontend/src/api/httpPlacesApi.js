import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#57: the page a place source chip opens).
 *   GET /api/v1/places/{id}
 *     -> 200 {id, name, address, phone | null, website | null, typical_wait_minutes | null,
 *             operating_hours: {mon..sun: [{opens, closes}]}, holiday_closures: [{date, name}]}
 *     -> 404 when the place doesn't exist or is inactive; 422 when id isn't a number.
 *   The task page's `place` fields (httpChecklistApi.js) plus id, website and typical wait.
 */
export async function getPlace(id) {
  const response = await fetch(`/api/v1/places/${encodeURIComponent(id)}`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}
