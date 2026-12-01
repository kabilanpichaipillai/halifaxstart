import { ApiError } from './ApiError';
import { isValidEmail, isValidPassword, normalizeEmail } from '../validation/signup';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { acceptMockInvite, findUsableMockInvite } from './mockInvites';
import {
  DISPLAY_NAME_MAX_LENGTH,
  LOCKOUT_MINUTES,
  LOGIN_ATTEMPT_LIMIT,
  LOGIN_ATTEMPT_WINDOW_MINUTES,
  REMEMBER_ME_DAYS,
  RESEND_COOLDOWN_SECONDS,
  RESET_LINK_HOURS,
  VERIFICATION_LINK_HOURS,
} from './constants';
import { BAD_REQUEST, CONFLICT, FORBIDDEN, TOO_MANY_REQUESTS, UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { DAY_MS, HOUR_MS, MINUTE_MS, MS_PER_SECOND, SECONDS_PER_MINUTE } from '../utils/time';

const HEX = 16;
const SALT_BYTES = 16;
const TOKEN_BYTES = 16;
const HASH_BITS = 256;
// #158: a demo admin for the mock (the real backend uses users.is_admin). Demo-only credentials.
const ADMIN_EMAIL = 'admin@dal.ca';
const ADMIN_PASSWORD = 'Admin-demo-pass1!';

/*
 * In-browser stand-in for the FastAPI auth endpoints until they are merged.
 * It mirrors the HTTP contract in httpAuthApi.js. Passwords are never stored in plain text: only a
 * salted PBKDF2 hash is kept (the real backend uses Argon2id/bcrypt). The session stands in for the
 * backend's cookies: localStorage for 30 days with "Remember me", sessionStorage (ends with the
 * browser) without it.
 */

export const SEEDED_EMAIL = 'existing@example.com';
export const SEEDED_PASSWORD = 'abcd1234';
// #10: the Google accounts offered by the mock account chooser (/mock-google), which stands in
// for Google's own "Choose an account" screen while the app runs on the mock API.
export const MOCK_GOOGLE_EMAIL = 'google.student@gmail.com';
export const MOCK_GOOGLE_ACCOUNTS = [
  { name: 'Google Student', email: MOCK_GOOGLE_EMAIL },
  { name: 'Alex Martin', email: 'alex.martin@gmail.com' },
];
export const MOCK_GOOGLE_PATH = '/mock-google';

const ACCOUNTS_KEY = 'hfx.mock.accounts';
const TOKENS_KEY = 'hfx.mock.verificationTokens';
const RESET_TOKENS_KEY = 'hfx.mock.resetTokens';
const FAILED_LOGINS_KEY = 'hfx.mock.failedLogins';
const SESSION_KEY = 'hfx.mock.session';

const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : BAD_REQUEST;
const lastResendAt = new Map();

function readJson(storage, key, fallback) {
  try {
    return JSON.parse(readStorage(storage, key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  writeStorage(storage, key, JSON.stringify(value));
}

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(HEX).padStart(2, '0')).join('');
}

function randomHex(bytes) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 10_000 },
    key,
    HASH_BITS,
  );
  return toHex(bits);
}

async function createAccount(password, isVerified) {
  const salt = randomHex(SALT_BYTES);
  return { salt, passwordHash: await hashPassword(password, salt), isVerified };
}

async function loadAccounts() {
  const accounts = readJson(localStorage, ACCOUNTS_KEY, null);
  if (accounts) return accounts;
  // A verified account so the duplicate-email message and log in can be tried straight away.
    const seeded = {
    [SEEDED_EMAIL]: await createAccount(SEEDED_PASSWORD, true),
    [ADMIN_EMAIL]: { ...(await createAccount(ADMIN_PASSWORD, true)), isAdmin: true },
  };
  writeJson(localStorage, ACCOUNTS_KEY, seeded);
  return seeded;
}

function saveAccounts(accounts) {
  writeJson(localStorage, ACCOUNTS_KEY, accounts);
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

function startSession(email, rememberMe) {
  endSession();
  if (rememberMe) {
    const expiresAt = Date.now() + REMEMBER_ME_DAYS * DAY_MS;
    writeJson(localStorage, SESSION_KEY, { email, expiresAt });
  } else {
    writeJson(sessionStorage, SESSION_KEY, { email });
  }
}

function endSession() {
  removeStorage(localStorage, SESSION_KEY);
  removeStorage(sessionStorage, SESSION_KEY);
}

export function currentSessionEmail() {
  const session =
    readJson(sessionStorage, SESSION_KEY, null) ?? readJson(localStorage, SESSION_KEY, null);
  if (!session?.email) return null;
  if (session.expiresAt && session.expiresAt <= Date.now()) {
    endSession();
    return null;
  }
  return session.email;
}

function sendVerificationEmail(email, verb) {
  // A new link replaces any earlier one; each link works once and expires after 24 hours.
  const tokens = Object.fromEntries(
    Object.entries(readJson(localStorage, TOKENS_KEY, {})).filter(([, t]) => t.email !== email),
  );
  const token = randomHex(TOKEN_BYTES);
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
  const token = randomHex(TOKEN_BYTES);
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
  for (const key of [ACCOUNTS_KEY, TOKENS_KEY, RESET_TOKENS_KEY, FAILED_LOGINS_KEY]) {
    removeStorage(localStorage, key);
  }
  endSession();
}
