import { ApiError } from "./ApiError";
import { currentSessionEmail } from "./mockAuthApi";
import { readStorage, writeStorage } from "../utils/storage";

// In-browser stand-in for the notification settings endpoints (see httpNotificationsApi.js),
// kept per signed-in student in this browser.
const SETTINGS_KEY = "hfx.mock.notifications";
const ALL_ON = {
  deadline_reminders: true,
  next_step_emails: true,
  weekly_summary: true,
};

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, SETTINGS_KEY)) ?? {};
  } catch {
    return {};
  }
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(401, "Not signed in");
  return email;
}

export async function getNotificationSettings() {
  return { ...ALL_ON, ...readAll()[signedInEmail()] };
}

export async function updateNotificationSettings(changes) {
  const email = signedInEmail();
  // Like the backend: only the three switches, and only true or false.
  const valid = Object.entries(changes).every(
    ([name, on]) => Object.hasOwn(ALL_ON, name) && typeof on === "boolean",
  );
  if (!valid) throw new ApiError(422, "Each switch is true or false");
  const saved = { ...(await getNotificationSettings()), ...changes };
  writeStorage(
    localStorage,
    SETTINGS_KEY,
    JSON.stringify({ ...readAll(), [email]: saved }),
  );
  return saved;
}
