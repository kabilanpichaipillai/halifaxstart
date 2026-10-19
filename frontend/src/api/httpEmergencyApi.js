import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#63). Works signed out too; the campus rows follow
 * the signed-in student's school (none when signed out or no school is set yet).
 *   GET /api/v1/emergency -> 200 {
 *     school: {short_name, name} | null,
 *     contacts: [{id, section, name, description, phone, last_verified_at}]
 *   }
 *   section is one of emergency | campus_security | mental_health | health | police.
 */
export async function getEmergencyContacts() {
  const response = await fetch('/api/v1/emergency', { method: 'GET', credentials: 'include' });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}
