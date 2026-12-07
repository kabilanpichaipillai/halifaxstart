// #57: longest question the Ask box takes. Same limit as the backend (app/schemas/assistant.py).
export const MAX_QUESTION_LENGTH = 500;

// #170 / CLAUDE.md §8: a SIN is never accepted or stored. Same rule as the backend
// (app/services/assistant.py): nine digits, optionally grouped 3-3-3 by spaces or dashes, not
// part of a longer number (so a 3-3-4 phone number is not a SIN).
const SIN = /(?<!\d)\d{3}[ -]?\d{3}[ -]?\d{3}(?!\d)/;

export const SIN_REFUSAL = 'Please don’t share your SIN here. Ask your question without the number.';

export function containsSin(text) {
  return SIN.test(text);
}
