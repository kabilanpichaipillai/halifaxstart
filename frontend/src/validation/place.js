import { ISO_DATE_LENGTH } from '../utils/dates';
// #56 (A2): the same rules as backend/app/schemas/admin_places.py, so most mistakes are caught
// before saving. The limits are the database column lengths.

export const PLACE_TYPES = [
  { value: 'service_canada', label: 'Service Canada' },
  { value: 'access_nova_scotia', label: 'Access Nova Scotia' },
  { value: 'bank', label: 'Bank' },
  { value: 'clinic', label: 'Clinic' },
  { value: 'school_office', label: 'School office' },
  { value: 'tax_clinic', label: 'Tax clinic' },
  { value: 'campus', label: 'Campus' },
  { value: 'grocery', label: 'Grocery' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'other', label: 'Other' },
];

export const DAYS = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

export const MAX_PERIODS_PER_DAY = 4;
export const MAX_HOLIDAYS = 60;
const LIMITS = { name: 255, address: 255, phone: 30, website: 500, notes: 2000, wait: 600 };
const HOLIDAY_NAME_LIMIT = 100;
const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]*$/;
const MIN_PHONE_DIGITS = 3;
// https only, so the page can always open the link safely.
const WEBSITE_PATTERN = /^https:\/\/[^\s/]+\.\S+$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function isRealDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, ISO_DATE_LENGTH) === value;
}

function requiredError(value, limit, label) {
  const found = text(value);
  if (!found) return `Enter the ${label}.`;
  return found.length > limit ? `Keep the ${label} to ${limit} characters.` : null;
}

function phoneError(value) {
  const phone = text(value);
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '').length;
  return PHONE_PATTERN.test(phone) && digits >= MIN_PHONE_DIGITS && phone.length <= LIMITS.phone
    ? null
    : 'Enter a phone number students can dial, e.g. 902-555-0100, or leave it empty.';
}

function websiteError(value) {
  const url = text(value);
  if (!url) return null;
  return WEBSITE_PATTERN.test(url) && url.length <= LIMITS.website
    ? null
    : 'Enter the website, starting with https://, or leave it empty.';
}

function waitError(value) {
  const wait = String(value ?? '').trim();
  if (!wait) return null;
  return /^\d+$/.test(wait) && Number(wait) <= LIMITS.wait
    ? null
    : `Enter a whole number of minutes from 0 to ${LIMITS.wait}, or leave it empty.`;
}

function dayError(label, periods) {
  if (periods.length > MAX_PERIODS_PER_DAY) {
    return `${label}: at most ${MAX_PERIODS_PER_DAY} opening periods.`;
  }
  if (periods.some((p) => !TIME_PATTERN.test(p.opens ?? '') || !TIME_PATTERN.test(p.closes ?? ''))) {
    return `${label}: enter an opening and a closing time.`;
  }
  if (periods.some((p) => p.opens >= p.closes)) {
    return `${label}: opening time must be before closing time.`;
  }
  const sorted = [...periods].sort((a, b) => a.opens.localeCompare(b.opens));
  if (sorted.some((p, i) => i > 0 && p.opens < sorted[i - 1].closes)) {
    return `${label}: opening periods overlap.`;
  }
  return null;
}

function hoursError(hours) {
  const messages = DAYS.map(({ key, label }) => dayError(label, hours?.[key] ?? []));
  return messages.find(Boolean) ?? null;
}

function holidaysError(closures) {
  const list = closures ?? [];
  if (list.length > MAX_HOLIDAYS) return `Add at most ${MAX_HOLIDAYS} holiday closures.`;
  if (list.some((c) => !isRealDate(c.date ?? ''))) return 'Each holiday needs a real date.';
  if (list.some((c) => !text(c.name) || text(c.name).length > HOLIDAY_NAME_LIMIT)) {
    return `Each holiday needs a name of up to ${HOLIDAY_NAME_LIMIT} characters.`;
  }
  if (new Set(list.map((c) => c.date)).size !== list.length) {
    return 'Each holiday date can only be listed once.';
  }
  return null;
}

/** `{field: message}` for every problem in the form; empty when it can be saved. */
export function validatePlace(form) {
  const errors = {
    name: requiredError(form.name, LIMITS.name, 'name'),
    type: PLACE_TYPES.some((t) => t.value === form.type) ? null : 'Choose a type.',
    address: requiredError(form.address, LIMITS.address, 'address'),
    phone: phoneError(form.phone),
    website: websiteError(form.website),
    typical_wait_minutes: waitError(form.typical_wait_minutes),
    notes: text(form.notes).length > LIMITS.notes ? `Keep the notes to ${LIMITS.notes} characters.` : null,
    hours: hoursError(form.operating_hours),
    holidays: holidaysError(form.holiday_closures),
  };
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}

/** The body the API takes: trimmed, blanks as null, every day present, earliest first. */
// Each day's opening periods, earliest first.
function hoursPayload(hours) {
  const byDay = hours ?? {};
  return Object.fromEntries(
    DAYS.map(({ key }) => [
      key,
      [...(byDay[key] ?? [])]
        .map((p) => ({ opens: p.opens, closes: p.closes }))
        .sort((a, b) => a.opens.localeCompare(b.opens)),
    ]),
  );
}

// Holiday closures, by date.
function closuresPayload(closures) {
  return [...(closures ?? [])]
    .map((c) => ({ date: c.date, name: text(c.name) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Minutes as a number, or null when left empty.
function waitMinutes(value) {
  const wait = String(value ?? '').trim();
  return wait === '' ? null : Number(wait);
}

export function toPlacePayload(form) {
  return {
    name: text(form.name),
    type: form.type,
    address: text(form.address),
    phone: text(form.phone) || null,
    website: text(form.website) || null,
    operating_hours: hoursPayload(form.operating_hours),
    holiday_closures: closuresPayload(form.holiday_closures),
    typical_wait_minutes: waitMinutes(form.typical_wait_minutes),
    school_ids: [...new Set(form.school_ids ?? [])],
    notes: text(form.notes) || null,
  };
}
