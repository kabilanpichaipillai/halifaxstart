import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#6):
 *   POST /api/v1/auth/signup               {email, password} -> 201 {email}
 *        409 for an email that can't be used (generic, no account enumeration), 422 invalid input
 *   POST /api/v1/auth/resend-verification  {email} -> 202
 *        429 with Retry-After (seconds) during the 60 s cooldown
 */
async function post(path, body) {
  const response = await fetch(`/api/v1/auth${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  const retryAfter = Number(response.headers.get('Retry-After')) || data?.retry_after || 0;
  const message = typeof data?.detail === 'string' ? data.detail : undefined;
  throw new ApiError(response.status, message, retryAfter);
}

export function signUp({ email, password }) {
  return post('/signup', { email, password });
}

export function resendVerification(email) {
  return post('/resend-verification', { email });
}
