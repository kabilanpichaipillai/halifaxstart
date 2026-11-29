import { ApiError } from './ApiError';

/*
 * #52b (A7) contract served by the FastAPI backend. Every route needs an admin session cookie:
 * 401 signed out, 403 for a student.
 *   GET   /api/v1/admin/assistant/summary
 *           -> 200 {today_asked, today_unanswered, estimated_cost_cad, daily_limit}
 *   GET   /api/v1/admin/assistant/unanswered[?include_addressed=true]
 *           -> 200 [{id, question_text, student_type, occurrence_count, last_asked_at,
 *                    is_addressed}], most asked first; it never says who asked
 *   PATCH /api/v1/admin/assistant/unanswered/{id}  {is_addressed} -> 200 row; 404 "Question not found"
 *   PUT   /api/v1/admin/assistant/limit            {limit: 1 to 1000} -> 200 {daily_limit}; 422
 */

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/assistant${path}`, {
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

export function getSummary() {
  return request('GET', '/summary');
}

/** Open questions, or every question when includeAddressed is true. */
export function listUnanswered(includeAddressed = false) {
  return request('GET', `/unanswered${includeAddressed ? '?include_addressed=true' : ''}`);
}

export function setAddressed(id, isAddressed) {
  return request('PATCH', `/unanswered/${id}`, { is_addressed: Boolean(isAddressed) });
}

export function setDailyLimit(limit) {
  return request('PUT', '/limit', { limit });
}
