import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { REMEMBER_ME_DAYS } from './constants';
import { DAY_MS } from '../utils/time';

/*
 * #179: what the mock auth API (mockAuthApi.js) keeps in the browser: accounts with salted
 * password hashes, one-time link tokens, failed log-ins and the session. Split out of
 * mockAuthApi.js so that file holds only the endpoints (Insufficient modularization).
 * Passwords are never stored in plain text: only a salted PBKDF2 hash is kept (the real backend
 * uses Argon2id/bcrypt). The session stands in for the backend's cookies: localStorage for 30 days
 * with "Remember me", sessionStorage (ends with the browser) without it.
 */

const HEX = 16;
const SALT_BYTES = 16;
const TOKEN_BYTES = 16;
const HASH_BITS = 256;
// #158: a demo admin for the mock (the real backend uses users.is_admin). Demo-only credentials.
const ADMIN_EMAIL = 'admin@dal.ca';
const ADMIN_PASSWORD = 'Admin-demo-pass1!';

export const SEEDED_EMAIL = 'existing@example.com';
export const SEEDED_PASSWORD = 'abcd1234';

const ACCOUNTS_KEY = 'hfx.mock.accounts';
export const TOKENS_KEY = 'hfx.mock.verificationTokens';
export const RESET_TOKENS_KEY = 'hfx.mock.resetTokens';
export const FAILED_LOGINS_KEY = 'hfx.mock.failedLogins';
const SESSION_KEY = 'hfx.mock.session';

export function readJson(storage, key, fallback) {
  try {
    return JSON.parse(readStorage(storage, key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(storage, key, value) {
  writeStorage(storage, key, JSON.stringify(value));
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(HEX).padStart(2, '0')).join('');
}

/** A random single-use link token. */
export function randomToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
}

export async function hashPassword(password, salt) {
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

export async function createAccount(password, isVerified) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(SALT_BYTES)));
  return { salt, passwordHash: await hashPassword(password, salt), isVerified };
}

export async function loadAccounts() {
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

export function saveAccounts(accounts) {
  writeJson(localStorage, ACCOUNTS_KEY, accounts);
}

export function endSession() {
  removeStorage(localStorage, SESSION_KEY);
  removeStorage(sessionStorage, SESSION_KEY);
}

export function startSession(email, rememberMe) {
  endSession();
  if (rememberMe) {
    const expiresAt = Date.now() + REMEMBER_ME_DAYS * DAY_MS;
    writeJson(localStorage, SESSION_KEY, { email, expiresAt });
  } else {
    writeJson(sessionStorage, SESSION_KEY, { email });
  }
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

/** Test helper: forget accounts, tokens, sessions and failed logins. */
export function clearAuthStore() {
  for (const key of [ACCOUNTS_KEY, TOKENS_KEY, RESET_TOKENS_KEY, FAILED_LOGINS_KEY]) {
    removeStorage(localStorage, key);
  }
  endSession();
}
