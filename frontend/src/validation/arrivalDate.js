import { addYears, formatDisplayDate, parseDisplayDate } from '../utils/dates';

// #13 wireframe proposal: arrival dates within 12 months either side of today. Future dates are
// allowed (not yet arrived) and so are past ones (signed up after landing). Change here if #13
// settles on another number.
export const ARRIVAL_RANGE_YEARS = 1;

export const ARRIVAL_MESSAGES = {
  invalid: 'Enter a date like 24/08/2026.',
  tooFar: (before) =>
    `That date is more than a year away. Check the year, or pick a date before ${before}.`,
  tooLongAgo: (after) =>
    `That date is more than a year ago. Check the year, or pick a date after ${after}.`,
};

/** The allowed range as exclusive bounds: a date must be after `after` and before `before`. */
export function arrivalDateRange(today) {
  return {
    after: addYears(today, -ARRIVAL_RANGE_YEARS),
    before: addYears(today, ARRIVAL_RANGE_YEARS),
  };
}

export function isInArrivalRange(iso, today) {
  const { after, before } = arrivalDateRange(today);
  return iso > after && iso < before;
}

/**
 * Checks what the student typed (DD/MM/YYYY). Returns the ISO date when it is valid, else an
 * error message. Empty input is neither valid nor an error: Next just stays disabled.
 */
export function validateArrivalDate(text, today) {
  if (text.trim() === '') return { value: '', error: '' };
  const iso = parseDisplayDate(text);
  if (!iso) return { value: '', error: ARRIVAL_MESSAGES.invalid };

  const { after, before } = arrivalDateRange(today);
  if (iso >= before) return { value: '', error: ARRIVAL_MESSAGES.tooFar(formatDisplayDate(before)) };
  if (iso <= after) {
    return { value: '', error: ARRIVAL_MESSAGES.tooLongAgo(formatDisplayDate(after)) };
  }
  return { value: iso, error: '' };
}
