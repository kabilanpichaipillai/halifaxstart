import { ApiError } from '../api/ApiError';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { listSchools } from './mockSchoolsAdminApi';
import { MAX_NAME_LENGTH, MAX_SORT_ORDER, SECTIONS, isDialable } from './httpEmergencyAdminApi';
import { NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';
import { latency } from '../api/mockLatency';

// A made slug leaves room for a -2 suffix under the backend's limit.
const MAX_SLUG_LENGTH = 90;

/*
 * In-browser stand-in for the admin Emergency contacts endpoints (#118/#162), with the same rules
 * as the backend. Numbers are kept in this browser's storage, so changes survive a page refresh.
 */

const CONTACTS_KEY = 'hfx.mock.adminEmergency';
const LATENCY_MS = latency();
const ADMIN_EMAIL = 'admin@hfxstart.local';

function sample(fields) {
  return {
    school_id: null,
    sort_order: 0,
    last_verified_at: null,
    is_active: true,
    updated_at: null,
    updated_by_email: null,
    ...fields,
  };
}

const INITIAL_CONTACTS = [
  sample({
    id: 1,
    slug: 'emergency-911',
    section: 'emergency',
    name: 'Emergency services',
    phone: '911',
    last_verified_at: '2026-11-10T15:00:00',
  }),
  sample({
    id: 2,
    slug: 'crisis-line',
    section: 'mental_health',
    name: 'Provincial mental health crisis line',
    phone: '1-888-429-8167',
  }),
  sample({
    id: 3,
    slug: 'health-811',
    section: 'health',
    name: '811 health line',
    phone: '811',
    sort_order: 1,
    last_verified_at: '2026-11-12T09:30:00',
  }),
  sample({
    id: 4,
    slug: 'halifax-police',
    section: 'police',
    name: 'Halifax Regional Police (non-emergency)',
    phone: '902-490-5020',
  }),
  sample({
    id: 5,
    slug: 'dal-security',
    section: 'campus_security',
    name: 'Dalhousie Security',
    phone: '902-494-4109',
    school_id: 1,
  }),
  sample({
    id: 6,
    slug: 'dal-health',
    section: 'health',
    name: 'Dal Student Health and Wellness',
    phone: '902-494-2171',
    school_id: 1,
    last_verified_at: '2026-11-11T10:00:00',
  }),
  sample({
    id: 7,
    slug: 'old-walk-in',
    section: 'health',
    name: 'Old walk-in clinic',
    phone: '902-555-0101',
    sort_order: 2,
    is_active: false,
  }),
];

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readContacts() {
  try {
    return JSON.parse(readStorage(localStorage, CONTACTS_KEY)) ?? INITIAL_CONTACTS;
  } catch {
    return INITIAL_CONTACTS;
  }
}

function saveContacts(contacts) {
  writeStorage(localStorage, CONTACTS_KEY, JSON.stringify(contacts));
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
}

function freeSlug(contacts, base) {
  const taken = new Set(contacts.map((c) => c.slug));
  let slug = base || 'contact';
  for (let n = 2; taken.has(slug); n += 1) slug = `${base || 'contact'}-${n}`;
  return slug;
}

const refuse = (message) => {
  throw new ApiError(UNPROCESSABLE, message);
};

function nameProblem(name) {
  if (!name) return 'Name is required';
  return name.length > MAX_NAME_LENGTH ? 'Name is too long' : undefined;
}

const isSortOrder = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_SORT_ORDER;
const nameOf = (data) => (typeof data.name === 'string' ? data.name.trim() : '');

// The rules on the number's own fields, in the backend's order: each gives a message, or undefined.
const CONTACT_RULES = [
  ({ name }) => nameProblem(name),
  ({ data }) => (isDialable(data.phone) ? undefined : 'Enter a phone number of at least 3 digits'),
  ({ data }) => (SECTIONS.some((s) => s.value === data.section) ? undefined : 'Unknown section'),
  ({ sortOrder }) => (isSortOrder(sortOrder) ? undefined : 'Sort order must be a whole number from 0 to 10000'),
];

// The first broken rule's message; later rules are not checked, as in an if chain.
function firstProblem(rules, input) {
  for (const rule of rules) {
    const problem = rule(input);
    if (problem) return problem;
  }
  return undefined;
}
const schoolExists = async (id) => (await listSchools()).some((s) => s.id === id);

// #180: one check per rule (the single validate() had a complexity of 13), in the backend's order.
async function validate(data) {
  const name = nameOf(data);
  const sortOrder = data.sort_order ?? 0;
  const schoolId = data.school_id ?? null;
  const problem = firstProblem(CONTACT_RULES, { data, name, sortOrder });
  if (problem) refuse(problem);
  if (schoolId !== null && !(await schoolExists(schoolId))) refuse('School not found');
  return { section: data.section, name, phone: data.phone.trim(), school_id: schoolId, sort_order: sortOrder };
}

// The page's own order: section by section, Halifax-wide rows before each school's.
function sorted(contacts) {
  const order = SECTIONS.map((s) => s.value);
  // #180: the sort keys in turn, instead of one long a - b || ... expression.
  const keys = [
    (c) => order.indexOf(c.section),
    (c) => c.school_id ?? 0,
    (c) => c.sort_order,
    (c) => c.id,
  ];
  return [...contacts].sort((a, b) => {
    for (const key of keys) {
      const diff = key(a) - key(b);
      // Like the || chain it replaces: 0 and NaN both mean "same so far, try the next key".
      if (diff) return diff;
    }
    return 0;
  });
}

async function withSchoolName(contact) {
  const schools = await listSchools();
  const school = schools.find((s) => s.id === contact.school_id);
  // The real API sends the short name; fall back to the full name if the mock school lacks one.
  return { ...contact, school_short_name: school ? (school.short_name ?? school.shortName ?? school.name) : null };
}

function stamp() {
  return { updated_at: new Date().toISOString(), updated_by_email: ADMIN_EMAIL };
}

function find(contacts, id) {
  const contact = contacts.find((c) => c.id === id);
  if (!contact) throw new ApiError(NOT_FOUND, 'Contact not found');
  return contact;
}

/** Every number, for the admin list. */
export async function listContacts() {
  await simulateLatency();
  return Promise.all(sorted(readContacts()).map(withSchoolName));
}

export async function createContact(data) {
  await simulateLatency();
  const contacts = readContacts();
  const fields = await validate(data);
  const contact = {
    id: Math.max(0, ...contacts.map((c) => c.id)) + 1,
    slug: freeSlug(contacts, slugify(fields.name)),
    is_active: true,
    // AC3: a number an admin adds is verified now.
    last_verified_at: new Date().toISOString(),
    ...fields,
    ...stamp(),
  };
  saveContacts([...contacts, contact]);
  return withSchoolName(contact);
}

export async function updateContact(id, data) {
  await simulateLatency();
  const contacts = readContacts();
  const current = find(contacts, id);
  const updated = {
    ...current,
    ...(await validate(data)),
    // Plain Save keeps the verified date; Save & Mark Verified sets it to now.
    last_verified_at: data.mark_verified === true ? new Date().toISOString() : current.last_verified_at,
    ...stamp(),
  };
  saveContacts(contacts.map((c) => (c.id === id ? updated : c)));
  return withSchoolName(updated);
}

export async function setContactActive(id, isActive) {
  await simulateLatency();
  const contacts = readContacts();
  const updated = { ...find(contacts, id), is_active: Boolean(isActive), ...stamp() };
  saveContacts(contacts.map((c) => (c.id === id ? updated : c)));
  return withSchoolName(updated);
}

/** Test helper: forget the stored numbers. */
export function resetMockEmergency() {
  removeStorage(localStorage, CONTACTS_KEY);
}
