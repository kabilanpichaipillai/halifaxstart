import { dayOfWeek, parseIsoDate } from '../utils/dates';
import { formatShortDate } from './rules';
import { HOURS_PER_HALF_DAY } from '../utils/time';

/*
 * #18 "Where to go" (wireframe p. 23): today's hours and coming holiday closures for a Place.
 * Pure functions on Halifax calendar dates (pass todayInHalifax()).
 */

// dayOfWeek(): 0 = Sunday … 6 = Saturday.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// How many coming closures to list.
export const CLOSURES_SHOWN = 3;

/** "08:30" → "8:30 am", "16:00" → "4:00 pm", "12:00" → "12:00 pm". */
export function formatTime(hhmm) {
  const [hours, minutes] = hhmm.split(':').map(Number);
  const suffix = hours < HOURS_PER_HALF_DAY ? 'am' : 'pm';
  const twelve = hours % HOURS_PER_HALF_DAY === 0 ? HOURS_PER_HALF_DAY : hours % HOURS_PER_HALF_DAY;
  return `${twelve}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function weekday(iso) {
  const { year, month, day } = parseIsoDate(iso);
  return dayOfWeek(year, month, day);
}

/** e.g. "8:30 am – 4:00 pm", "Closed today", or "Closed today (Remembrance Day)". */
export function hoursToday(place, today) {
  const holiday = place.holiday_closures.find((closure) => closure.date === today);
  if (holiday) return `Closed today (${holiday.name})`;
  const periods = place.operating_hours[DAY_KEYS[weekday(today)]] ?? [];
  if (periods.length === 0) return 'Closed today';
  return periods
    .map(({ opens, closes }) => `${formatTime(opens)} – ${formatTime(closes)}`)
    .join(', ');
}

/** The next few closures from today on, earliest first: [{ date, label }], label "Wed 11 Nov · Remembrance Day". */
export function upcomingClosures(place, today, limit = CLOSURES_SHOWN) {
  return place.holiday_closures
    .filter((closure) => closure.date >= today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(0, limit)
    .map((closure) => ({
      date: closure.date,
      label: `${WEEKDAY_NAMES[weekday(closure.date)]} ${formatShortDate(closure.date, today)} · ${closure.name}`,
    }));
}

/** Q15: directions open the phone's maps app (Google Maps' universal link) at the office address. */
export function directionsUrl(place) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.address)}`;
}
