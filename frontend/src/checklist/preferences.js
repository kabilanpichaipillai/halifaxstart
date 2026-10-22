import { readStorage, writeStorage } from '../utils/storage';

// #17: "Hide completed" is remembered in this browser.
const HIDE_COMPLETED_KEY = 'hfx.checklist.hideCompleted';

export function readHideCompleted() {
  return readStorage(localStorage, HIDE_COMPLETED_KEY) === 'true';
}

export function saveHideCompleted(hide) {
  writeStorage(localStorage, HIDE_COMPLETED_KEY, String(hide));
}
