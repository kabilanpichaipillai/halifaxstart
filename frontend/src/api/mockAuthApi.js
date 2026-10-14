import { ApiError } from './ApiError';
import { isValidEmail, isValidPassword, normalizeEmail } from '../validation/signup';
import { readStorage, writeStorage } from '../utils/storage';
import { RESEND_COOLDOWN_SECONDS } from './constants';

/*
 * In-browser stand-in for the FastAPI auth endpoints until they are merged.
 * It mirrors the HTTP contract in httpAuthApi.js. It only remembers which emails are registered:
 * passwords are never stored here (the real backend stores a bcrypt hash).
 */

export const SEEDED_EMAIL = 'existing@example.com';

const USERS_KEY = 'hfx.mock.registeredEmails';
const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : 400;
const lastResendAt = new Map();

function loadEmails() {
  try {
    return new Set(JSON.parse(readStorage(localStorage, USERS_KEY)) ?? [SEEDED_EMAIL]);
  } catch {
    return new Set([SEEDED_EMAIL]);
  }
}

function saveEmails(emails) {
  writeStorage(localStorage, USERS_KEY, JSON.stringify([...emails]));
}

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

export async function signUp({ email, password }) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  if (!isValidEmail(normalized) || !isValidPassword(password)) {
    throw new ApiError(422, 'Invalid email or password');
  }

  const emails = loadEmails();
  if (emails.has(normalized)) throw new ApiError(409);

  emails.add(normalized);
  saveEmails(emails);
  console.info(`[mock] Verification email sent to ${normalized} (link valid 24 h, single use).`);
  return { email: normalized };
}

export async function resendVerification(email) {
  await simulateLatency();
  const normalized = normalizeEmail(email);
  const elapsedMs = Date.now() - (lastResendAt.get(normalized) ?? -Infinity);
  const cooldownMs = RESEND_COOLDOWN_SECONDS * 1000;
  if (elapsedMs < cooldownMs) {
    throw new ApiError(429, 'Too many requests', Math.ceil((cooldownMs - elapsedMs) / 1000));
  }

  lastResendAt.set(normalized, Date.now());
  console.info(`[mock] Verification email re-sent to ${normalized}.`);
  return null;
}

/** Test helper: forget registered emails and resend timestamps. */
export function resetMockAuth() {
  lastResendAt.clear();
  try {
    localStorage.removeItem(USERS_KEY);
  } catch {
    // Storage unavailable: nothing to reset.
  }
}
