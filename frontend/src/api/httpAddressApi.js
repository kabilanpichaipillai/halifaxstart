import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#15, the Address section of Profile).
 *   GET    /api/v1/profile/address            -> 200 {address: string | null}
 *   PUT    /api/v1/profile/address {address}  -> 200 {address} as saved (trimmed)
 *          422 under 3 or over 255 characters after trimming, or holding a SIN;
 *          409 before onboarding has started (the address lives on the student profile)
 *   DELETE /api/v1/profile/address            -> 200 {address: null} (also when there was none)
 *   GET    /api/v1/profile/address/suggestions?q=...
 *          -> 200 {suggestions: [string]}, at most 5 one-line addresses near Halifax; empty when
 *          the search is down, so the typed address can still be saved.
 *          422 when q is under 3 or over 100 characters after trimming, or holds a SIN.
 *   All: 401 signed out, 403 until the email is verified. The address is encrypted at rest and
 *   no other response (other students, admin screens) ever includes it. The visit pack's
 *   directions start from it when saved (`directions.from_campus` is then false).
 */
const ADDRESS_URL = '/api/v1/profile/address';

async function parse(response) {
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

export async function getAddress() {
  return (await parse(await fetch(ADDRESS_URL, { method: 'GET', credentials: 'include' }))).address;
}

export async function saveAddress(address) {
  const response = await fetch(ADDRESS_URL, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address }),
  });
  return (await parse(response)).address;
}

export async function clearAddress() {
  return (await parse(await fetch(ADDRESS_URL, { method: 'DELETE', credentials: 'include' })))
    .address;
}

export async function suggestAddresses(query) {
  const url = `${ADDRESS_URL}/suggestions?${new URLSearchParams({ q: query })}`;
  return (await parse(await fetch(url, { method: 'GET', credentials: 'include' }))).suggestions;
}
