import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#57: the page a place source chip opens).
 *   GET /api/v1/places/{id}
 *     -> 200 {id, name, address, phone | null,
 *             operating_hours: {mon..sun: [{opens, closes}]}, holiday_closures: [{date, name}]}
 *     -> 404 when the place doesn't exist or is inactive.
 *   Same Place fields as the task page's `place` (httpChecklistApi.js), plus its id.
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
