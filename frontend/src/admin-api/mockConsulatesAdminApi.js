import COUNTRIES from '../data/countries.json';
import { validateConsulate } from '../validation/consulate';
import { ApiError } from '../api/ApiError';
import { getCurrentUser } from '../api/mockAuthApi';
import { readConsulateRecords, saveConsulateRecords } from '../api/mockConsulates';
import { CONFLICT, FORBIDDEN, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';

/*
 * #64 (A4): in-browser stand-in for the admin Consulates endpoints (contract in
 * httpConsulatesAdminApi.js). It edits the same records the mock Emergency page reads, so a save
 * shows there too.
 */

const DETAIL_FIELDS = ['office_name', 'city', 'address', 'phone', 'email', 'official_url'];

async function signedInAdminEmail() {
  const user = await getCurrentUser();
  if (!user.is_admin) throw new ApiError(FORBIDDEN, 'Not allowed');
  return user.email;
}

function cleanDetails(data, countryCode) {
  if (Object.keys(validateConsulate({ ...data, country_code: countryCode })).length) {
    throw new ApiError(UNPROCESSABLE);
  }
  const details = Object.fromEntries(DETAIL_FIELDS.map((key) => [key, (data[key] ?? '').trim()]));
  return { ...details, email: details.email || null };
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

function replace(records, updated) {
  saveConsulateRecords(records.map((record) => (record.id === updated.id ? updated : record)));
  return updated;
}

function find(records, id) {
  const record = records.find((item) => item.id === id);
  if (!record) throw new ApiError(NOT_FOUND, 'Consulate not found');
  return record;
}

/** Every consulate by country name, turned off ones included. */
export async function listConsulates() {
  await signedInAdminEmail();
  return readConsulateRecords().sort((a, b) => a.country_name.localeCompare(b.country_name, 'en'));
}

export async function createConsulate(data) {
  const email = await signedInAdminEmail();
  const code = (data.country_code ?? '').trim().toUpperCase();
  const details = cleanDetails(data, code);
  const records = readConsulateRecords();
  if (records.some((record) => record.country_code === code)) {
    throw new ApiError(CONFLICT, 'That country already has a consulate');
  }
  const record = stamp(
    {
      id: Math.max(0, ...records.map((item) => item.id)) + 1,
      country_code: code,
      country_name: COUNTRIES.find((country) => country.code === code).name,
      ...details,
      is_active: true,
    },
    email,
    true,
  );
  saveConsulateRecords([...records, record]);
  return record;
}

export async function updateConsulate(id, data) {
  const email = await signedInAdminEmail();
  const records = readConsulateRecords();
  const current = find(records, id);
  const details = cleanDetails(data, current.country_code);
  return replace(records, stamp({ ...current, ...details }, email, Boolean(data.mark_verified)));
}

export async function setConsulateActive(id, isActive) {
  const email = await signedInAdminEmail();
  const records = readConsulateRecords();
  const current = find(records, id);
  return replace(records, stamp({ ...current, is_active: Boolean(isActive) }, email, false));
}
