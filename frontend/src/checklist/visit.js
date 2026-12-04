import { dayHours } from '../utils/hours';
import { formatTime } from './places';

/*
 * #55 visit pack ("Prepare my visit"): pure helpers on Halifax calendar dates. The backend sends
 * today and tomorrow already worked out (app/services/opening_hours.py); the mock uses dayHours to
 * do the same.
 */

// #181: dayHours lives in src/utils/hours.js (shared with the mock API); exported here as before.
export { dayHours };

/** "8:30 am – 4:00 pm", several periods joined by commas, "Closed (Christmas Day)" or "Closed". */
export function dayHoursText({ periods, holiday }) {
  if (holiday) return `Closed (${holiday})`;
  if (periods.length === 0) return 'Closed';
  return periods
    .map(({ opens, closes }) => `${formatTime(opens)} – ${formatTime(closes)}`)
    .join(', ');
}

/**
 * Q15: bus directions in the phone's maps app (Google Maps' universal link). Without an origin
 * the maps app starts from where the student is.
 */
export function transitDirectionsUrl({ origin, destination }) {
  const params = new URLSearchParams({ api: '1' });
  if (origin) params.set('origin', origin);
  params.set('destination', destination);
  params.set('travelmode', 'transit');
  return `https://www.google.com/maps/dir/?${params}`;
}

/** "About 30 minutes", or null when the office's typical wait isn't known. */
export function waitText(minutes) {
  if (minutes == null) return null;
  return `About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}
