import { ApiError } from '../api/ApiError';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { listSchools } from './mockSchoolsAdminApi';
import { ORG_TYPES } from './httpOrganisationsAdminApi';
import { resetMockInvites, saveMockInvite } from '../api/mockInvites';
import { CONFLICT, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';
import { DAY_MS } from '../utils/time';
import { latency } from '../api/mockLatency';

const BASE36 = 36;
// As in the backend (organisations.name).
const MAX_NAME_LENGTH = 150;

/*
 * In-browser stand-in for the admin Organisations endpoints until the backend has them (#50).
 * Organisations are kept in this browser's storage, so changes survive a page refresh.
 */

const ORGS_KEY = 'hfx.mock.organisations';
const LATENCY_MS = latency();
const INVITE_DAYS = 7;

const INITIAL_ORGS = [
  {
    id: 1,
    name: 'Dalhousie International Centre',
    school_id: 1,
    school_name: 'Dalhousie University',
    type: 'international_office',
    is_verified: true,
  },
  {
    id: 2,
    name: 'Dalhousie Student Union',
    school_id: 1,
    school_name: 'Dalhousie University',
    type: 'student_union',
    is_verified: true,
  },
  {
    id: 3,
    name: "Saint Mary's Students' Association",
    school_id: 2,
    school_name: "Saint Mary's University",
    type: 'student_union',
    is_verified: false,
  },
];

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readOrgs() {
  try {
    return JSON.parse(readStorage(localStorage, ORGS_KEY)) ?? INITIAL_ORGS;
  } catch {
    return INITIAL_ORGS;
  }
}

function saveOrgs(orgs) {
  writeStorage(localStorage, ORGS_KEY, JSON.stringify(orgs));
}

// The school already has an organisation of that name (another one, when editing).
const nameTaken = (orgs, ownId, school, name) =>
  orgs.some((o) => o.id !== ownId && o.school_id === school.id && o.name.toLowerCase() === name.toLowerCase());

const fitsName = (name) => name.length > 0 && name.length <= MAX_NAME_LENGTH;
const orgName = (data) => (data.name ?? '').trim();

// #180: one check per rule (validate() had a complexity of 8), in the backend's order.
async function validate(data, orgs, ownId = null) {
  const name = orgName(data);
  if (!fitsName(name)) throw new ApiError(UNPROCESSABLE, 'Name is required (150 characters max)');
  if (!ORG_TYPES.some((t) => t.value === data.type)) throw new ApiError(UNPROCESSABLE, 'Choose a type');
  const school = (await listSchools()).find((s) => s.id === Number(data.school_id));
  if (!school) throw new ApiError(UNPROCESSABLE, 'Choose a school');
  if (nameTaken(orgs, ownId, school, name)) {
    throw new ApiError(CONFLICT, 'That school already has an organisation with this name');
  }
  return { name, school_id: school.id, school_name: school.name, type: data.type };
}

/** Every organisation, for the admin list. */
export async function listOrganisations() {
  await simulateLatency();
  return readOrgs();
}

export async function createOrganisation(data) {
  await simulateLatency();
  const orgs = readOrgs();
  const fields = await validate(data, orgs);
  const org = {
    id: Math.max(0, ...orgs.map((o) => o.id)) + 1,
    ...fields,
    is_verified: Boolean(data.is_verified),
  };
  saveOrgs([...orgs, org]);
  return org;
}

export async function updateOrganisation(id, data) {
  await simulateLatency();
  const orgs = readOrgs();
  const current = orgs.find((o) => o.id === id);
  if (!current) throw new ApiError(NOT_FOUND, 'Organisation not found');
  const updated = {
    ...current,
    ...(await validate(data, orgs, id)),
    is_verified: data.is_verified ?? current.is_verified,
  };
  saveOrgs(orgs.map((o) => (o.id === id ? updated : o)));
  return updated;
}

/** A sign-up link tied to the organisation, valid for seven days. */
export async function createInvite(id, email) {
  await simulateLatency();
  const address = (email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new ApiError(UNPROCESSABLE, 'Enter a valid email');
  const org = readOrgs().find((o) => o.id === id);
  if (!org) throw new ApiError(NOT_FOUND, 'Organisation not found');
  const token = Math.random().toString(BASE36).slice(2) + Date.now().toString(BASE36);
  const expires = new Date(Date.now() + INVITE_DAYS * DAY_MS);
  // #114: remembered so the mock sign-up can check the link, like the real backend does.
  saveMockInvite(token, {
    email: address,
    organisationName: org.name,
    expiresAt: expires.getTime(),
    acceptedAt: null,
  });
  return {
    email: address,
    invite_url: `${window.location.origin}/signup?invite=${token}`,
    expires_at: expires.toISOString(),
  };
}

/** Test helper: forget the stored organisations. */
export function resetMockOrganisations() {
  removeStorage(localStorage, ORGS_KEY);
  resetMockInvites();
}
