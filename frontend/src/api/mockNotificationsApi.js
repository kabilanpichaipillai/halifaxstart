import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { readStorage, writeStorage } from '../utils/storage';
import { NOT_FOUND, UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';

const BASE36 = 36;

// In-browser stand-in for the notification endpoints (see httpNotificationsApi.js), kept per
// student in this browser. The mock sends no emails, so unsubscribeTokenFor() stands in for the
// token a real email link carries.
const SETTINGS_KEY = 'hfx.mock.notifications';
const TOKENS_KEY = 'hfx.mock.unsubscribe-tokens';
const ALL_ON = {
  deadline_reminders: true,
  next_step_emails: true,
  weekly_summary: true,
};

function readJson(key) {
  try {
    return JSON.parse(readStorage(localStorage, key)) ?? {};
  } catch {
    return {};
  }
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  return email;
}

function settingsFor(email) {
  return { ...ALL_ON, ...readJson(SETTINGS_KEY)[email] };
}

function saveFor(email, changes) {
  const saved = { ...settingsFor(email), ...changes };
  writeStorage(
    localStorage,
    SETTINGS_KEY,
    JSON.stringify({ ...readJson(SETTINGS_KEY), [email]: saved }),
  );
  return saved;
}

export async function getNotificationSettings() {
  return settingsFor(signedInEmail());
}

export async function updateNotificationSettings(changes) {
  const email = signedInEmail();
  // Like the backend: only the three switches, and only true or false.
  const valid = Object.entries(changes).every(
    ([name, on]) => Object.hasOwn(ALL_ON, name) && typeof on === 'boolean',
  );
  if (!valid) throw new ApiError(UNPROCESSABLE, 'Each switch is true or false');
  return saveFor(email, changes);
}

/** The student's unsubscribe token, made on first use (the backend makes it with the settings). */
export function unsubscribeTokenFor(email) {
  const tokens = readJson(TOKENS_KEY);
  if (!tokens[email]) {
    tokens[email] = `mock-${Math.random().toString(BASE36).slice(2)}`;
    writeStorage(localStorage, TOKENS_KEY, JSON.stringify(tokens));
  }
  return tokens[email];
}

export async function unsubscribe(token, type) {
  if (!Object.hasOwn(ALL_ON, type)) throw new ApiError(UNPROCESSABLE, 'Unknown email type');
  const tokens = readJson(TOKENS_KEY);
  const email = Object.keys(tokens).find((key) => tokens[key] === token);
  if (!email) throw new ApiError(NOT_FOUND, 'This unsubscribe link is not valid.');
  saveFor(email, { [type]: false });
  return { type };
}
