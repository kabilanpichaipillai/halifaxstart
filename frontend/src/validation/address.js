import { containsSin, FEEDBACK_SIN_REFUSAL } from './taskFeedback';

// #15: the limits PUT /api/v1/profile/address checks, after trimming.
export const ADDRESS_MIN_LENGTH = 3;
export const ADDRESS_MAX_LENGTH = 255;
export const ADDRESS_TOO_SHORT = 'Enter at least 3 characters.';
export const ADDRESS_TOO_LONG = `Keep the address to ${ADDRESS_MAX_LENGTH} characters.`;
export const ADDRESS_SIN_REFUSAL = FEEDBACK_SIN_REFUSAL;

/** Why the address can't be saved as typed, or null when it can. */
export function addressError(text) {
  const address = text.trim();
  if (address.length < ADDRESS_MIN_LENGTH) return ADDRESS_TOO_SHORT;
  if (address.length > ADDRESS_MAX_LENGTH) return ADDRESS_TOO_LONG;
  // CLAUDE.md §8: a SIN is never sent, not even to the suggestion search.
  if (containsSin(address)) return ADDRESS_SIN_REFUSAL;
  return null;
}

/** Suggestions start at the 3rd character (REQ-PROF-003). */
export function wantsSuggestions(query) {
  const text = query.trim();
  return text.length >= ADDRESS_MIN_LENGTH && !containsSin(text);
}
