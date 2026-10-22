import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#5, #6). The session lives in an HttpOnly cookie:
 * a 30-day refresh cookie with remember_me, a browser-session cookie without it.
 *   POST /api/v1/auth/signup               {email, password} -> 201 {email, is_verified}
 *        signs the student in; 409 for an email that can't be used (generic), 422 invalid input
 *   POST /api/v1/auth/login                {email, password, remember_me} -> 200 {email, is_verified}
 *        401 for any bad credentials (generic); 429 + Retry-After after 10 failures in 15 minutes
 *   POST /api/v1/auth/refresh              -> 200 {email, is_verified}, rotates the refresh cookie
 *        401 when the session has expired or was logged out (cookies cleared)
 *   POST /api/v1/auth/logout               -> 204, clears the session cookies
 *   GET  /api/v1/auth/me                   -> 200 {email, is_verified}, 401 when not signed in
 *   POST /api/v1/auth/verify-email         {token} -> 200 {email, is_verified: true}
 *        400 when the link is invalid, already used, or older than 24 hours
 *   POST /api/v1/auth/resend-verification  {email} -> 202
 *        429 with Retry-After (seconds) during the 60 s cooldown
 *   POST /api/v1/auth/forgot-password      {email} -> 202, whether or not the email has an account
 *        (no account enumeration); emails a reset link that works once and expires after 1 hour
 *   POST /api/v1/auth/reset-password/check {token} -> 204 while the link can still be used
 *        400 when the link is invalid, already used, or older than 1 hour (doesn't use it up)
 *   POST /api/v1/auth/reset-password       {token, password} -> 200 {email, is_verified}
 *        uses up the link, signs the student in (browser-session cookie) and ends their other
 *        sessions; 400 for an invalid/used/expired link, 422 when the password breaks the rule
 */
async function request(method, path, body) {
  const response = await fetch(`/api/v1/auth${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  const retryAfter = Number(response.headers.get('Retry-After')) || data?.retry_after || 0;
  const message = typeof data?.detail === 'string' ? data.detail : undefined;
  throw new ApiError(response.status, message, retryAfter);
}

export function signUp({ email, password }) {
  return request('POST', '/signup', { email, password });
}

export function logIn({ email, password, rememberMe }) {
  return request('POST', '/login', { email, password, remember_me: rememberMe });
}

export function logOut() {
  return request('POST', '/logout');
}

export function getCurrentUser() {
  return request('GET', '/me');
}

export function verifyEmail(token) {
  return request('POST', '/verify-email', { token });
}

export function resendVerification(email) {
  return request('POST', '/resend-verification', { email });
}

export function requestPasswordReset(email) {
  return request('POST', '/forgot-password', { email });
}

export function checkResetToken(token) {
  return request('POST', '/reset-password/check', { token });
}

export function resetPassword({ token, password }) {
  return request('POST', '/reset-password', { token, password });
}
