import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#185, the Notifications page of #62).
 *   GET   /api/v1/notifications/settings
 *     -> 200 {deadline_reminders, next_step_emails, weekly_summary} (all true until changed)
 *   PATCH /api/v1/notifications/settings  {any of the three: true | false}
 *     -> 200 all three switches as saved; 422 for null, a non-boolean or an unknown field
 *   Both: 401 signed out, 403 until the email is verified.
 *   POST  /api/v1/notifications/unsubscribe?token=...&type=<one of the three>   (#186, no sign-in)
 *     -> 200 {type}; 404 when no student has the token; 422 for a missing part or unknown type.
 *     Mail apps POST the same address for their own Unsubscribe button (RFC 8058).
 */
const SETTINGS_URL = '/api/v1/notifications/settings';
const UNSUBSCRIBE_URL = '/api/v1/notifications/unsubscribe';

async function parse(response) {
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

export async function getNotificationSettings() {
  return parse(await fetch(SETTINGS_URL, { method: 'GET', credentials: 'include' }));
}

export async function updateNotificationSettings(changes) {
  const response = await fetch(SETTINGS_URL, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });
  return parse(response);
}

export async function unsubscribe(token, type) {
  // The token in the link says whose switch it is, so no cookies are sent.
  const query = new URLSearchParams({ token, type });
  return parse(await fetch(`${UNSUBSCRIBE_URL}?${query}`, { method: 'POST', credentials: 'omit' }));
}
