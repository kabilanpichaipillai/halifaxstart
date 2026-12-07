import { DAY_MS, MONTHS_PER_YEAR } from './time';

// YYYY-MM-DD and YYYY-MM-DDTHH:MM:SS: toISOString() cut to the date, or to whole seconds with no zone.
export const ISO_DATE_LENGTH = 10;
export const ISO_DATE_TIME_LENGTH = 19;
const YEAR_DIGITS = 4;
// CLAUDE.md §8: all date logic uses Halifax time, whatever time zone the device is in.
export const HALIFAX_TIME_ZONE = 'America/Halifax';

/*
 * Calendar dates are plain ISO strings ("2026-08-24"): no time or time zone, so they never shift
 * by a day, and they compare correctly as strings.
 */

/** Today's date in Halifax, e.g. "2026-08-20". */
export function todayInHalifax(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HALIFAX_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function toIsoDate(year, month, day) {
  return `${String(year).padStart(YEAR_DIGITS, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** "2026-08-24" → { year: 2026, month: 8, day: 24 } */
export function parseIsoDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month, day };
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Same day `years` later (or earlier); 29 February becomes 28 February in other years. */
export function addYears(iso, years) {
  const { year, month, day } = parseIsoDate(iso);
  const target = year + years;
  return toIsoDate(target, month, Math.min(day, daysInMonth(target, month)));
}

/** "2026-08-24" → "24/08/2026", the format students type and read. */
export function formatDisplayDate(iso) {
  const { year, month, day } = parseIsoDate(iso);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

/** "24/08/2026" (or "24/8/2026") → "2026-08-24"; null if it isn't a real date in that format. */
export function parseDisplayDate(text) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  if (month < 1 || month > MONTHS_PER_YEAR || day < 1 || day > daysInMonth(year, month)) return null;
  return toIsoDate(year, month, day);
}

function toUtc(iso) {
  const { year, month, day } = parseIsoDate(iso);
  return Date.UTC(year, month - 1, day);
}

/** "2026-08-24" + 7 → "2026-08-31" */
export function addDays(iso, days) {
  const date = new Date(toUtc(iso) + days * DAY_MS);
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Whole days from `fromIso` to `toIso`: negative when `toIso` is earlier. */
export function daysBetween(fromIso, toIso) {
  return Math.round((toUtc(toIso) - toUtc(fromIso)) / DAY_MS);
}
