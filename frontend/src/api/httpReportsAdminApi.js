import { ApiError } from './ApiError';

/*
 * Contract the FastAPI backend serves for the admin report queue (A5, #48/#112). Every route needs
 * an admin cookie (401 signed out, 403 for a student).
 *   GET   /api/v1/admin/reports?status=open|resolved|dismissed  -> 200 [row], newest first; 422 bad tab
 *   PATCH /api/v1/admin/reports/{id}  {action: resolve | dismiss | hide}  -> 200 row
 *         -> 409 "This report was already handled", 404 unknown, 422 unknown action
 *   row = {id, task: {id, title}, reason, comment, status, created_at, updated_at, action_taken,
 *          handled_by_email, resolved_at}
 *   Rows never name the student who reported. Resolve and dismiss file the report under that tab;
 *   hide turns the task off, so students no longer see it, and files the report under Resolved
 *   with action_taken "hidden". Times are UTC without a zone (MariaDB DATETIME).
 */

export const REPORT_TABS = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

export const REPORT_ACTIONS = ['resolve', 'dismiss', 'hide'];

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/reports${path}`, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

/** One tab of the queue: 'open', 'resolved' or 'dismissed'. */
export function listReports(status) {
  return request('GET', `?status=${encodeURIComponent(status)}`);
}

/** action: 'resolve', 'dismiss' or 'hide'. Returns the handled row (who and when). */
export function handleReport(id, action) {
  return request('PATCH', `/${id}`, { action });
}
