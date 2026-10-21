import { readStorage, writeStorage } from '../utils/storage';

// #63: the last copy of the student's emergency numbers, so the page opens offline and can say
// when the numbers were saved. Kept on log out: they aren't private and may be needed offline.
const SAVED_CONTACTS_KEY = 'hfx.emergency.saved';

/** Returns `{ data, savedAt }` from the last successful load, or null. */
export function readSavedContacts() {
  try {
    const saved = JSON.parse(readStorage(localStorage, SAVED_CONTACTS_KEY));
    return Array.isArray(saved?.data?.contacts) && saved.savedAt ? saved : null;
  } catch {
    return null;
  }
}

export function saveContacts(data, now = new Date()) {
  const saved = { data, savedAt: now.toISOString() };
  writeStorage(localStorage, SAVED_CONTACTS_KEY, JSON.stringify(saved));
  return saved;
}
