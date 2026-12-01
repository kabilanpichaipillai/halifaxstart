import { readStorage, writeStorage } from '../utils/storage';
import { toPlacePayload, validatePlace } from '../validation/place';
import { ApiError } from '../api/ApiError';
import { getCurrentUser } from '../api/mockAuthApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import { listSchools } from './mockSchoolsAdminApi';
import { CONFLICT, FORBIDDEN, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';

// A made slug leaves room for a -2 suffix under the backend's 100 characters.
const MAX_SLUG_LENGTH = 95;

/*
 * #56 (A2): in-browser stand-in for the admin Places endpoints (contract in
 * httpPlacesAdminApi.js), with the same rules as the backend. Places are kept in this browser's
 * storage, so changes survive a page refresh.
 */

const RECORDS_KEY = 'hfx.mock.placeRecords';
const DUPLICATE = 'A place with that name and address already exists';
const TYPES = { 'service-canada-halifax': 'service_canada', 'access-nova-scotia': 'access_nova_scotia' };

const byName = (a, b) => a.name.localeCompare(b.name, 'en');

function initialRecords() {
  return Object.entries(MOCK_PLACES).map(([slug, place], index) => ({
    id: index + 1,
    slug,
    name: place.name,
    type: TYPES[slug] ?? 'other',
    address: place.address,
    phone: place.phone ?? null,
    website: null,
    operating_hours: place.operating_hours,
    holiday_closures: place.holiday_closures,
    typical_wait_minutes: null,
    school_ids: [],
    notes: null,
    last_verified_at: null,
    is_active: true,
    updated_at: null,
    updated_by_email: null,
  }));
}

function readRecords() {
  try {
    return JSON.parse(readStorage(localStorage, RECORDS_KEY)) ?? initialRecords();
  } catch {
    return initialRecords();
  }
}

function saveRecords(records) {
  writeStorage(localStorage, RECORDS_KEY, JSON.stringify(records));
}

async function signedInAdminEmail() {
  const user = await getCurrentUser();
  if (!user.is_admin) throw new ApiError(FORBIDDEN, 'Not allowed');
  return user.email;
}

async function cleanDetails(data, records, ownId) {
  if (Object.keys(validatePlace(data)).length) throw new ApiError(UNPROCESSABLE);
  const details = toPlacePayload(data);
  const known = new Set((await listSchools()).map((school) => school.id));
  if (details.school_ids.some((id) => !known.has(id))) {
    throw new ApiError(UNPROCESSABLE, 'A school does not exist');
  }
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const taken = records.some(
    (r) => r.id !== ownId && same(r.name, details.name) && same(r.address ?? '', details.address),
  );
  if (taken) throw new ApiError(CONFLICT, DUPLICATE);
  return { ...details, school_ids: details.school_ids.sort((a, b) => a - b) };
}

function slugify(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SLUG_LENGTH)
      .replace(/-+$/, '') || 'place'
  );
}

function freeSlug(records, base) {
  const taken = new Set(records.map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

function stamp(record, email, verified) {
  const now = new Date().toISOString();
  return {
    ...record,
    updated_at: now,
    updated_by_email: email,
    last_verified_at: verified ? now : record.last_verified_at,
  };
}

function find(records, id) {
  const record = records.find((item) => item.id === id);
  if (!record) throw new ApiError(NOT_FOUND, 'Place not found');
  return record;
}

function replace(records, updated) {
  saveRecords(records.map((record) => (record.id === updated.id ? updated : record)));
  return updated;
}

/** Every place by name, turned off ones included. */
export async function listPlaces() {
  await signedInAdminEmail();
  return readRecords().sort(byName);
}

export async function createPlace(data) {
  const email = await signedInAdminEmail();
  const records = readRecords();
  const details = await cleanDetails(data, records, null);
  const record = stamp(
    {
      id: Math.max(0, ...records.map((item) => item.id)) + 1,
      slug: freeSlug(records, slugify(details.name)),
      ...details,
      last_verified_at: null,
      is_active: true,
    },
    email,
    true,
  );
  saveRecords([...records, record]);
  return record;
}

export async function updatePlace(id, data) {
  const email = await signedInAdminEmail();
  const records = readRecords();
  const current = find(records, id);
  const details = await cleanDetails(data, records, id);
  return replace(records, stamp({ ...current, ...details }, email, Boolean(data.mark_verified)));
}

export async function setPlaceActive(id, isActive) {
  const email = await signedInAdminEmail();
  const records = readRecords();
  const current = find(records, id);
  return replace(records, stamp({ ...current, is_active: Boolean(isActive) }, email, false));
}
