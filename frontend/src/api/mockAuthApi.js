import { ApiError } from './ApiError';
import { isValidEmail, isValidPassword, normalizeEmail } from '../validation/signup';
import { acceptMockInvite, findUsableMockInvite } from './mockInvites';
import {
  DISPLAY_NAME_MAX_LENGTH,
  LOCKOUT_MINUTES,
  LOGIN_ATTEMPT_LIMIT,
  LOGIN_ATTEMPT_WINDOW_MINUTES,
  RESEND_COOLDOWN_SECONDS,
  RESET_LINK_HOURS,
  VERIFICATION_LINK_HOURS,
} from './constants';
import { BAD_REQUEST, CONFLICT, FORBIDDEN, TOO_MANY_REQUESTS, UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { HOUR_MS, MINUTE_MS, MS_PER_SECOND, SECONDS_PER_MINUTE } from '../utils/time';
import {
  clearAuthStore,
  createAccount,
  currentSessionEmail,
  endSession,
  FAILED_LOGINS_KEY,
  hashPassword,
  loadAccounts,
  randomToken,
  readJson,
  RESET_TOKENS_KEY,
  saveAccounts,
  startSession,
  TOKENS_KEY,
  writeJson,
} from './mockAuthStore';

/*
 * In-browser stand-in for the FastAPI auth endpoints until they are merged.
 * It mirrors the HTTP contract in httpAuthApi.js. What it keeps in the browser (accounts, tokens,
 * the session) is in mockAuthStore.js (#179).
 */

// Other mocks and the tests read these from here, as before the split.
export { currentSessionEmail, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthStore';
// #10: the Google accounts offered by the mock account chooser (/mock-google), which stands in
// for Google's own "Choose an account" screen while the app runs on the mock API.
export const MOCK_GOOGLE_EMAIL = 'google.student@gmail.com';
export const MOCK_GOOGLE_ACCOUNTS = [
  { name: 'Google Student', email: MOCK_GOOGLE_EMAIL },
  { name: 'Alex Martin', email: 'alex.martin@gmail.com' },
];
export const MOCK_GOOGLE_PATH = '/mock-google';

const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : BAD_REQUEST;
const lastResendAt = new Map();

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function toUser(email, account) {
  const saved = account ?? {};
  let user = { email, is_verified: Boolean(saved.isVerified) };
  // Like is_admin below, display_name is only added when there is one.
  if (saved.displayName) user = { ...user, display_name: saved.displayName };
  // #114: only present for a student who signed up through an organisation invite.
  if (saved.organisationName) user = { ...user, organisation_name: saved.organisationName };
  // The real backend always sends is_admin; the mock adds it only for admins.
  return saved.isAdmin ? { ...user, is_admin: true } : user;
}

function sendVerificationEmail(email, verb) {
  // A new link replaces any earlier one; each link works once and expires after 24 hours.
  const tokens = Object.fromEntries(
    Object.entries(readJson(localStorage, TOKENS_KEY, {})).filter(([, t]) => t.email !== email),
  );
  const token = randomToken();
  tokens[token] = { email, expiresAt: Date.now() + VERIFICATION_LINK_HOURS * HOUR_MS };
  writeJson(localStorage, TOKENS_KEY, tokens);
  console.info(
    `[mock] Verification email ${verb} to ${email} (link valid 24 h, single use): ` +
      `${window.location.origin}/verify-email?token=${token}`,
  );
  return token;
}

const INVALID_INVITE = 'This invitation is invalid or has expired';

// #114: the invite a sign-up uses, or null without one. The link must be usable and for this same
// email, like the real backend checks.
function inviteFor(invite, normalized) {
  if (!invite) return null;
  const usableInvite = findUsableMockInvite(invite);
  if (!usableInvite || normalizeEmail(usableInvite.email) !== normalized) {
    throw new ApiError(BAD_REQUEST, INVALID_INVITE);
  }
  return usableInvite;
}

export async function signUp({ email, password, invite }) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  if (!isValidEmail(normalized) || !isValidPassword(password)) {
    throw new ApiError(UNPROCESSABLE, 'Invalid email or password');
  }
  const usableInvite = inviteFor(invite, normalized);

  const accounts = await loadAccounts();
  if (accounts[normalized]) throw new ApiError(CONFLICT);

  accounts[normalized] = await createAccount(password, false);
  if (usableInvite) {
    accounts[normalized].organisationName = usableInvite.organisationName;
    acceptMockInvite(invite);
  }
  saveAccounts(accounts);
  sendVerificationEmail(normalized, 'sent');
  // Signing up also signs the student in (session ends with the browser).
  startSession(normalized, false);
  return toUser(normalized, accounts[normalized]);
}

/** #114: stands in for POST /auth/invite/check. Does not use the link up. */
export async function checkInvite(token) {
  await simulateLatency();
  const invite = findUsableMockInvite(token);
  if (!invite) throw new ApiError(BAD_REQUEST, INVALID_INVITE);
  return { organisation_name: invite.organisationName, email: invite.email };
}

// Unknown emails and wrong passwords take the same path (a hash is always worked out), so neither
// reveals which was wrong.
async function passwordMatches(account, password) {
  const passwordHash = await hashPassword(password, account?.salt ?? 'no-account');
  return Boolean(account) && passwordHash === account.passwordHash;
}

// A failed log in: counted, and on the 10th in 15 minutes the email is locked (#5).
function recordFailure(failedLogins, normalized, record, now) {
  const windowStart = now - LOGIN_ATTEMPT_WINDOW_MINUTES * MINUTE_MS;
  const failures = [...record.failures.filter((at) => at > windowStart), now];
  if (failures.length >= LOGIN_ATTEMPT_LIMIT) {
    failedLogins[normalized] = { failures: [], lockedUntil: now + LOCKOUT_MINUTES * MINUTE_MS };
    writeJson(localStorage, FAILED_LOGINS_KEY, failedLogins);
    throw new ApiError(TOO_MANY_REQUESTS, 'Too many attempts', LOCKOUT_MINUTES * SECONDS_PER_MINUTE);
  }
  failedLogins[normalized] = { failures, lockedUntil: 0 };
  writeJson(localStorage, FAILED_LOGINS_KEY, failedLogins);
  throw new ApiError(UNAUTHORIZED, 'Invalid email or password');
}

export async function logIn({ email, password, rememberMe }) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  const now = Date.now();
  const failedLogins = readJson(localStorage, FAILED_LOGINS_KEY, {});
  const record = failedLogins[normalized] ?? { failures: [], lockedUntil: 0 };

  if (record.lockedUntil > now) {
    throw new ApiError(TOO_MANY_REQUESTS, 'Too many attempts', Math.ceil((record.lockedUntil - now) / MS_PER_SECOND));
  }

  const account = (await loadAccounts())[normalized];
  if (await passwordMatches(account, password)) {
    delete failedLogins[normalized];
    writeJson(localStorage, FAILED_LOGINS_KEY, failedLogins);
    startSession(normalized, rememberMe);
    return toUser(normalized, account);
  }
  return recordFailure(failedLogins, normalized, record, now);
}

/**
 * #10: stands in for GET /auth/google/start. The real API leaves the app for Google; the mock
 * sends the student to its pretend account chooser instead, so they still pick an account.
 */
export async function continueWithGoogle({ origin = 'login', rememberMe = false } = {}) {
  const query = new URLSearchParams({ origin, remember_me: String(rememberMe) });
  return { redirect_to: `${MOCK_GOOGLE_PATH}?${query}` };
}

/**
 * #10: stands in for GET /auth/google/callback once an account is chosen. Like the backend, a new
 * Google account is created with no password and, like an email sign-up, unverified with an
 * activation link sent to the inbox. A returning one signs in without a duplicate, and an existing
 * account with the same email is linked; an unverified one loses its password (nobody proved they
 * own the inbox when it was set) and gets a fresh activation link.
 */
// A new Google account, or an unverified email account nobody proved they own, is (re)created.
const needsGoogleAccount = (existing) => !existing || (!existing.isVerified && !existing.google);

export async function finishGoogleSignIn({ email, rememberMe = false }) {
  await simulateLatency();
  const normalized = String(email ?? '').trim().toLowerCase();
  if (!normalized.includes('@')) throw new ApiError(BAD_REQUEST, 'Invalid Google account');
  const accounts = await loadAccounts();
  const existing = accounts[normalized];
  if (needsGoogleAccount(existing)) {
    accounts[normalized] = { salt: null, passwordHash: null, isVerified: false, google: true };
    saveAccounts(accounts);
    sendVerificationEmail(normalized, 'sent');
  }
  startSession(normalized, rememberMe);
  return { ...toUser(normalized, accounts[normalized]), is_new: !existing };
}
// #158: the dedicated admin sign-in. Same checks and lockout as logIn; a student gets the
// same generic error and no session.
export async function adminLogIn(credentials) {
  const user = await logIn(credentials);
  if (!user.is_admin) {
    await logOut();
    throw new ApiError(UNAUTHORIZED, 'Invalid credentials');
  }
  return user;
}
export async function logOut() {
  await simulateLatency();
  endSession();
  return null;
}

// The display name to save: trimmed, null when blank; too long is refused.
function displayNameToSave(displayName) {
  const name = (displayName ?? '').trim() || null;
  if (name && name.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new ApiError(UNPROCESSABLE, `Display name must be at most ${DISPLAY_NAME_MAX_LENGTH} characters.`);
  }
  return name;
}

/** #155: saves the display name (trimmed; blank clears it; 100 characters max). */
export async function updateProfile({ displayName }) {
  await simulateLatency();
  const email = currentSessionEmail();
  const accounts = await loadAccounts();
  const account = email ? accounts[email] : null;
  if (!account) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  if (!account.isVerified) throw new ApiError(FORBIDDEN, 'Verify your email to continue');
  const name = displayNameToSave(displayName);
  accounts[email] = { ...account, displayName: name };
  saveAccounts(accounts);
  return toUser(email, accounts[email]);
}

export async function getCurrentUser() {
  await simulateLatency();
  const email = currentSessionEmail();
  const account = email ? (await loadAccounts())[email] : null;
  if (!account) {
    endSession();
    throw new ApiError(UNAUTHORIZED, 'Not signed in');
  }
  return toUser(email, account);
}

export async function verifyEmail(token) {
  await simulateLatency();
  const tokens = readJson(localStorage, TOKENS_KEY, {});
  const entry = tokens[token];
  if (!entry || entry.expiresAt <= Date.now()) {
    throw new ApiError(BAD_REQUEST, 'This verification link is invalid or has expired');
  }

  delete tokens[token];
  writeJson(localStorage, TOKENS_KEY, tokens);
  const accounts = await loadAccounts();
  if (!accounts[entry.email]) throw new ApiError(BAD_REQUEST, 'This verification link is invalid');
  accounts[entry.email].isVerified = true;
  saveAccounts(accounts);
  return toUser(entry.email, accounts[entry.email]);
}

export async function resendVerification(email) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  const elapsedMs = Date.now() - (lastResendAt.get(normalized) ?? -Infinity);
  const cooldownMs = RESEND_COOLDOWN_SECONDS * MS_PER_SECOND;
  if (elapsedMs < cooldownMs) {
    throw new ApiError(TOO_MANY_REQUESTS, 'Too many requests', Math.ceil((cooldownMs - elapsedMs) / MS_PER_SECOND));
  }

  lastResendAt.set(normalized, Date.now());
  // Same 202 whether or not the email is registered or already verified (no account enumeration).
  const account = (await loadAccounts())[normalized];
  if (account && !account.isVerified) sendVerificationEmail(normalized, 're-sent');
  return null;
}

export async function requestPasswordReset(email) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  // Same 202 whether or not the email has an account, so nobody can fish for registered emails.
  if (!(await loadAccounts())[normalized]) return null;

  // A new link replaces any earlier one; each link works once and expires after 1 hour.
  const tokens = Object.fromEntries(
    Object.entries(readJson(localStorage, RESET_TOKENS_KEY, {})).filter(
      ([, t]) => t.email !== normalized,
    ),
  );
  const token = randomToken();
  tokens[token] = { email: normalized, expiresAt: Date.now() + RESET_LINK_HOURS * HOUR_MS };
  writeJson(localStorage, RESET_TOKENS_KEY, tokens);
  console.info(
    `[mock] Password reset email sent to ${normalized} (link valid 1 h, single use): ` +
      `${window.location.origin}/reset-password?token=${token}`,
  );
  return null;
}

function usableResetToken(token) {
  const tokens = readJson(localStorage, RESET_TOKENS_KEY, {});
  const entry = tokens[token];
  if (!entry || entry.expiresAt <= Date.now()) {
    throw new ApiError(BAD_REQUEST, 'This reset link is invalid or has expired');
  }
  return { tokens, entry };
}

export async function checkResetToken(token) {
  await simulateLatency();
  usableResetToken(token);
  return null;
}

export async function resetPassword({ token, password }) {
  await simulateLatency();
  const { tokens, entry } = usableResetToken(token);
  if (!isValidPassword(password)) throw new ApiError(UNPROCESSABLE, 'Invalid password');

  delete tokens[token];
  writeJson(localStorage, RESET_TOKENS_KEY, tokens);
  const accounts = await loadAccounts();
  if (!accounts[entry.email]) throw new ApiError(BAD_REQUEST, 'This reset link is invalid');
  const { isVerified, organisationName } = accounts[entry.email];
  accounts[entry.email] = { ...(await createAccount(password, isVerified)), organisationName };
  saveAccounts(accounts);

  // A new password also clears any lockout from the failed attempts that led here.
  const failedLogins = readJson(localStorage, FAILED_LOGINS_KEY, {});
  delete failedLogins[entry.email];
  writeJson(localStorage, FAILED_LOGINS_KEY, failedLogins);
  startSession(entry.email, false);
  return toUser(entry.email, accounts[entry.email]);
}

/** Test helper: forget accounts, tokens, sessions, failed logins and resend timestamps. */
export function resetMockAuth() {
  lastResendAt.clear();
  clearAuthStore();
}
