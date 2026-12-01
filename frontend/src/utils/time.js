// #180: time units by name, so durations read as what they are (e.g. INVITE_DAYS * DAY_MS) instead
// of each file multiplying 24 * 60 * 60 * 1000 itself.
export const MS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE = 60;
export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const DAYS_PER_WEEK = 7;
export const MONTHS_PER_YEAR = 12;
// A 12-hour clock: 1 pm is hour 13.
export const HOURS_PER_HALF_DAY = 12;

export const MINUTE_MS = SECONDS_PER_MINUTE * MS_PER_SECOND;
export const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS;
export const DAY_MS = HOURS_PER_DAY * HOUR_MS;
