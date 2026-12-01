import { ApiError } from '../api/ApiError';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { CONFLICT, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';
import { latency } from '../api/mockLatency';

// As in the backend (schools.name, schools.short_name).
const MAX_NAME_LENGTH = 150;
const MAX_SHORT_NAME_LENGTH = 20;

/*
 * In-browser stand-in for the admin Schools endpoints until the backend has them (#113).
 * Schools are kept in this browser's storage, so changes survive a page refresh.
 */

const SCHOOLS_KEY = 'hfx.mock.schools';
const LATENCY_MS = latency();

const INITIAL_SCHOOLS = [
  { id: 1, short_name: 'DAL', name: 'Dalhousie University', city: 'Halifax', website: 'https://www.dal.ca', includes_transit_pass: false, is_active: true },
  { id: 2, short_name: 'SMU', name: "Saint Mary's University", city: 'Halifax', website: 'https://www.smu.ca', includes_transit_pass: false, is_active: true },
  { id: 3, short_name: 'MSVU', name: 'Mount Saint Vincent University', city: 'Halifax', website: 'https://www.msvu.ca', includes_transit_pass: false, is_active: true },
  { id: 4, short_name: 'NSCC', name: 'Nova Scotia Community College', city: 'Halifax', website: 'https://www.nscc.ca', includes_transit_pass: false, is_active: true },
  {
    id: 5,
    short_name: 'Other',
    name: 'Other',
    city: 'Halifax',
    website: null,
    includes_transit_pass: false,
    is_active: true,
  },
];

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readSchools() {
  try {
    return JSON.parse(readStorage(localStorage, SCHOOLS_KEY)) ?? INITIAL_SCHOOLS;
  } catch {
    return INITIAL_SCHOOLS;
  }
}

function saveSchools(schools) {
  writeStorage(localStorage, SCHOOLS_KEY, JSON.stringify(schools));
}

const trimmed = (value) => (value ?? '').trim();
const fits = (text, max) => text.length > 0 && text.length <= max;

// What is saved: the trimmed names, empty city and website as null.
function toSchool(data, name, shortName) {
  return {
    name,
    short_name: shortName,
    city: trimmed(data.city) || null,
    website: trimmed(data.website) || null,
    includes_transit_pass: Boolean(data.includes_transit_pass),
  };
}

// #180: one check per rule (the single validate() had a complexity of 13), in the backend's order.
function validate(data, schools, ownId = null) {
  const name = trimmed(data.name);
  const shortName = trimmed(data.short_name);
  if (!fits(name, MAX_NAME_LENGTH)) throw new ApiError(UNPROCESSABLE, 'Name is required (150 characters max)');
  if (!fits(shortName, MAX_SHORT_NAME_LENGTH)) {
    throw new ApiError(UNPROCESSABLE, 'Short name is required (20 characters max)');
  }
  const taken = schools.some(
    (school) => school.id !== ownId && school.short_name.toLowerCase() === shortName.toLowerCase(),
  );
  if (taken) throw new ApiError(CONFLICT, 'That short name is already used');
  return toSchool(data, name, shortName);
}

/** Every school, active or not, for the admin list. */
export async function listSchools() {
  await simulateLatency();
  return readSchools();
}

export async function createSchool(data) {
  await simulateLatency();
  const schools = readSchools();
  const fields = validate(data, schools);
  const school = { id: Math.max(0, ...schools.map((s) => s.id)) + 1, ...fields, is_active: true };
  saveSchools([...schools, school]);
  return school;
}

export async function updateSchool(id, data) {
  await simulateLatency();
  const schools = readSchools();
  const current = schools.find((school) => school.id === id);
  if (!current) throw new ApiError(NOT_FOUND, 'School not found');
   const updated = {
    ...current,
    ...validate(data, schools, id),
    is_active: data.is_active ?? current.is_active,
  };
  saveSchools(schools.map((school) => (school.id === id ? updated : school)));
  return updated;
}

export async function setSchoolActive(id, isActive) {
  await simulateLatency();
  const schools = readSchools();
  const current = schools.find((school) => school.id === id);
  if (!current) throw new ApiError(NOT_FOUND, 'School not found');
  const updated = { ...current, is_active: Boolean(isActive) };
  saveSchools(schools.map((school) => (school.id === id ? updated : school)));
  return updated;
}

/** Test helper: forget the stored schools. */
export function resetMockSchools() {
  removeStorage(localStorage, SCHOOLS_KEY);
}