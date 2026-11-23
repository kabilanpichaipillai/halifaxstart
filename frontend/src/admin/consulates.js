import { HALIFAX_TIME_ZONE } from '../utils/dates';

// #64 (A4): list helpers for the admin Consulates pages.

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeZone: HALIFAX_TIME_ZONE,
});

/**
 * "22 Nov 2026" in Halifax time, or null. The API sends UTC times without a zone
 * ("2026-11-22T21:30:00"), so one is added before reading them.
 */
export function formatAdminDate(value) {
  if (!value) return null;
  const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : dateFormat.format(date);
}

// Lower case without accents, so "montreal" finds Montréal.
function normalise(text) {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export const SHOW_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Shown to students' },
  { value: 'inactive', label: 'Turned off' },
];

export const SORT_OPTIONS = [
  { value: 'country', label: 'Country' },
  { value: 'verified', label: 'Last verified, oldest first' },
];

function matchesSearch(consulate, query) {
  const wanted = normalise(query.trim());
  return (
    !wanted ||
    [consulate.country_name, consulate.city, consulate.office_name].some((text) =>
      normalise(text).includes(wanted),
    )
  );
}

function matchesShow(consulate, show) {
  if (show === 'active') return consulate.is_active;
  if (show === 'inactive') return !consulate.is_active;
  return true;
}

// Never verified first, then the oldest check, so what most needs checking is at the top.
function byLastVerified(a, b) {
  if (a.last_verified_at === b.last_verified_at) return 0;
  if (!a.last_verified_at) return -1;
  if (!b.last_verified_at) return 1;
  return a.last_verified_at < b.last_verified_at ? -1 : 1;
}

/** The rows to show, from the list already sorted by country name. */
export function visibleConsulates(consulates, { query, show, sort }) {
  const rows = consulates.filter(
    (consulate) => matchesSearch(consulate, query) && matchesShow(consulate, show),
  );
  // Array.prototype.sort is stable, so equal dates stay in country order.
  return sort === 'verified' ? rows.sort(byLastVerified) : rows;
}
