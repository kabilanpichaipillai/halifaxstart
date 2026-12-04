import { dayOfWeek, parseIsoDate } from './dates';

// #181: a Place's opening hours on a given day, shared by the visit pack (src/checklist) and the
// mock API (src/api), so src/api does not depend on src/checklist.

// operating_hours keys, indexed by dayOfWeek (0 = Sunday).
export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** One day of a Place: { date, periods: [{opens, closes}], holiday }. A holiday is closed. */
export function dayHours(place, iso) {
  const holiday = place.holiday_closures.find((closure) => closure.date === iso);
  if (holiday) return { date: iso, periods: [], holiday: holiday.name };
  const { year, month, day } = parseIsoDate(iso);
  const periods = place.operating_hours[DAY_KEYS[dayOfWeek(year, month, day)]] ?? [];
  return { date: iso, periods, holiday: null };
}
