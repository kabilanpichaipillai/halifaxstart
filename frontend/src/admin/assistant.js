// #52b (A7): helpers for the admin Assistant page.

export const MIN_DAILY_LIMIT = 1;
export const MAX_DAILY_LIMIT = 1000;
export const LIMIT_ERROR = `Enter a whole number from ${MIN_DAILY_LIMIT} to ${MAX_DAILY_LIMIT}.`;

const STUDENT_TYPES = {
  international: 'International',
  domestic: 'Domestic',
  unknown: 'Not set yet',
};

/** The limit as a number, or null when the text is not a whole number in range. */
export function parseLimit(text) {
  const trimmed = String(text).trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= MIN_DAILY_LIMIT && value <= MAX_DAILY_LIMIT ? value : null;
}

export function formatCost(dollars) {
  return `$${Number(dollars).toFixed(2)}`;
}

export function studentTypeLabel(value) {
  return STUDENT_TYPES[value] ?? value;
}

/** Stored times are UTC without a zone; show them in Halifax time. */
export function formatLastAsked(iso) {
  const utc = /[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Halifax',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(utc));
}
