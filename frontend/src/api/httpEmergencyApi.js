import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#63). Works signed out too; the campus rows follow
 * the signed-in student's school (none when signed out or no school is set yet).
 *   GET /api/v1/emergency -> 200 {
 *     school: {short_name, name} | null,
 *     contacts: [{id, section, name, phone, last_verified_at}],
 *     home_country: ISO 3166 alpha-2 | null,
 *     consulate: {country_code, country_name, office_name, city, address, phone, email | null,
 *                 official_url} | null,
 *     consulates: [same shape as consulate],
 *     featured_country_codes: [ISO 3166 alpha-2]
 *   }
 *   section is one of emergency | campus_security | mental_health | health | police.
 *   #64: consulate is the active record for the student's home_country, or null when none exists.
 *   #64: consulates is every active record, by country_name, for the "All consulates" box and
 *   its search; featured_country_codes are the 15 countries Group 6 named, which the box lists
 *   until the student searches.
 */
export async function getEmergencyContacts() {
  const response = await fetch('/api/v1/emergency', { method: 'GET', credentials: 'include' });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}
