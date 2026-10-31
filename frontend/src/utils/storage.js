// Browser storage can be unavailable (private mode, blocked site data); never let that break the UI.
export function readStorage(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore: the value just won't survive a reload.
  }
}

const PENDING_EMAIL_KEY = 'hfx.pendingVerificationEmail';

export function savePendingVerificationEmail(email) {
  writeStorage(sessionStorage, PENDING_EMAIL_KEY, email);
}

export function readPendingVerificationEmail() {
  return readStorage(sessionStorage, PENDING_EMAIL_KEY);
}

export function removeStorage(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}
