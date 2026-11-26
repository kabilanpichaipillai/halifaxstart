import { PLACE_TYPES } from '../validation/place';

// #56 (A2): list helpers for the admin Places pages. Dates are formatted by formatAdminDate in
// admin/consulates.js.

export const SHOW_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Turned off' },
];

export const SORT_OPTIONS = [
  { value: 'name', label: 'Name' },
  { value: 'verified', label: 'Last verified, oldest first' },
];

export function typeLabel(value) {
  return PLACE_TYPES.find((type) => type.value === value)?.label ?? value;
}

// Lower case without accents, so "montreal" finds Montréal.
function normalise(text) {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function matchesSearch(place, query) {
  const wanted = normalise(query.trim());
  return !wanted || [place.name, place.address].some((t) => normalise(t).includes(wanted));
}

function matchesShow(place, show) {
  if (show === 'active') return place.is_active;
  if (show === 'inactive') return !place.is_active;
  return true;
}

// Never verified first, then the oldest check, so what most needs checking is at the top.
function byLastVerified(a, b) {
  if (a.last_verified_at === b.last_verified_at) return 0;
  if (!a.last_verified_at) return -1;
  if (!b.last_verified_at) return 1;
  return a.last_verified_at < b.last_verified_at ? -1 : 1;
}

/** The rows to show, from the list already sorted by name. */
export function visiblePlaces(places, { query, type, show, sort }) {
  const rows = places.filter(
    (place) =>
      matchesSearch(place, query) && (!type || place.type === type) && matchesShow(place, show),
  );
  // Array.prototype.sort is stable, so equal dates stay in name order.
  return sort === 'verified' ? rows.sort(byLastVerified) : rows;
}
