import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#5, #6). The session lives in an HttpOnly cookie:
 * a 30-day refresh cookie with remember_me, a browser-session cookie without it.
 *   POST /api/v1/auth/signup               {email, password, confirmPassword, invite?} -> 201 {email, is_verified}
 *        signs the student in; 409 for an email that can't be used (generic), 422 invalid input
 *        With `invite` (#114, from /signup?invite=...) the account joins the organisation and the
 *        response has organisation_name; 400 when the link is invalid, used, expired or for
 *        another email
 *   POST /api/v1/auth/invite/check         {token} -> 200 {organisation_name, email}
 *        400 when the link is invalid, used or expired (doesn't use it up)
 *   POST /api/v1/auth/login                {email, password, remember_me} -> 200 {email, is_verified}
 *        401 for any bad credentials (generic); 429 + Retry-After after 10 failures in 15 minutes
 *   POST /api/v1/admin/login               {email, password, remember_me} -> 200 {email, is_verified, is_admin}
 *        401 for bad credentials or a non-admin (same generic error); 429 + Retry-After as above
 *   POST /api/v1/auth/refresh              -> 200 {email, is_verified}, rotates the refresh cookie
 *        401 when the session has expired or was logged out (cookies cleared)
 *   POST /api/v1/auth/logout               -> 204, clears the session cookies
 *   GET  /api/v1/auth/me                   -> 200 {email, is_verified, display_name, organisation_name}, 401 when not signed in
 *   PATCH /api/v1/auth/me                  {display_name} -> 200 the user (#155); trimmed, blank clears
 *        it, 100 characters max (422); 403 until the account is activated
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
 *   GET  /api/v1/auth/google/start?origin=login|signup&remember_me=bool   (#10, a page navigation)
 *        -> 302 to Google. Google returns to /api/v1/auth/google/callback, which sets the same
 *        session cookies as log in and redirects to /check-email until the account is activated
 *        (a new Google account gets an activation email, like an email sign-up), then to
 *        /onboarding (new account) or /checklist, or back to
 *        /<origin>?google_error=cancelled|unverified|conflict|unavailable|failed
 *   App routes other than auth (e.g. /api/v1/onboarding) answer 403 until the account is activated.
 */
async function request(method, path, body, base = '/api/v1/auth') {
  const response = await fetch(`${base}${path}`, {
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

export function signUp({ email, password, confirmPassword, invite }) {
  return request('POST', '/signup', {
    email,
    password,
    confirmPassword,
    ...(invite ? { invite } : {}),
  });
}

/** #114: who sent an organisation invite link, so the sign-up page can say so. */
export function checkInvite(token) {
  return request('POST', '/invite/check', { token });
}

export function logIn({ email, password, rememberMe }) {
  return request('POST', '/login', { email, password, remember_me: rememberMe });
}
// #158: the dedicated admin sign-in route (REQ-AUTH-006).
export function adminLogIn({ email, password, rememberMe }) {
  return request('POST', '/login', { email, password, remember_me: rememberMe }, '/api/v1/admin');
}

export function logOut() {
  return request('POST', '/logout');
}

export function getCurrentUser() {
  return request('GET', '/me');
}

/** #155: saves the display name from the Profile page. */
export function updateProfile({ displayName }) {
  return request('PATCH', '/me', { display_name: displayName });
}

// #10: leaves the app for Google, so the promise never settles; the backend redirects back.
export function continueWithGoogle({ origin, rememberMe = false }) {
  const query = new URLSearchParams({ origin, remember_me: String(rememberMe) });
  window.location.assign(`/api/v1/auth/google/start?${query}`);
  return new Promise(() => {});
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
