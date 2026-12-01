import { GENERAL_CONTACTS } from '../emergency/generalContacts';
import { getCurrentUser, SEEDED_EMAIL } from './mockAuthApi';
import {
  homeCountryFor,
  listMockConsulates,
  MOCK_CONSULATES,
  mockConsulateFor,
} from './mockConsulates';

/*
 * In-browser stand-in for GET /api/v1/emergency (see httpEmergencyApi.js) until the backend and
 * admin content (A10) exist. Numbers in the 902-555-01xx range are placeholders waiting on Group 6
 * naming a content owner (Q13); every number must be verified before release.
 */

const SCHOOLS = {
  DAL: {
    name: 'Dalhousie University',
    contacts: [
      ['campus_security', 'Dalhousie University', '902-494-4109'],
      ['mental_health', 'Campus Counselling', '902-494-2171'],
      ['health', 'Campus Health Centre', '902-494-2171'],
      ['health', 'Walk-in Clinic', '902-555-0101'],
    ],
  },
  SMU: {
    name: "Saint Mary's University",
    contacts: [
      ['campus_security', "Saint Mary's University", '902-555-0120'],
      ['mental_health', 'Campus Counselling', '902-555-0121'],
      ['health', 'Campus Health Centre', '902-555-0122'],
      ['health', 'Walk-in Clinic', '902-555-0123'],
    ],
  },
  MSVU: {
    name: 'Mount Saint Vincent University',
    contacts: [
      ['campus_security', 'Mount Saint Vincent University', '902-555-0130'],
      ['mental_health', 'Campus Counselling', '902-555-0131'],
      ['health', 'Campus Health Centre', '902-555-0132'],
      ['health', 'Walk-in Clinic', '902-555-0133'],
    ],
  },
  NSCC: {
    name: 'Nova Scotia Community College',
    contacts: [
      ['campus_security', 'Nova Scotia Community College', '902-555-0140'],
      ['mental_health', 'Campus Counselling', '902-555-0141'],
      ['health', 'Campus Health Centre', '902-555-0142'],
      ['health', 'Walk-in Clinic', '902-555-0143'],
    ],
  },
};

const SCHOOL_EMAIL_DOMAINS = { 'dal.ca': 'DAL', 'smu.ca': 'SMU', 'msvu.ca': 'MSVU', 'nscc.ca': 'NSCC' };

// Onboarding (#13) will save the real school; until then the mock guesses it from the email domain.
// The seeded account is a Dalhousie student so the campus rows can be tried straight away.
function schoolFor(email) {
  if (email === SEEDED_EMAIL) return 'DAL';
  const domain = email.split('@')[1] ?? '';
  const match = Object.keys(SCHOOL_EMAIL_DOMAINS).find(
    (schoolDomain) => domain === schoolDomain || domain.endsWith(`.${schoolDomain}`),
  );
  return match ? SCHOOL_EMAIL_DOMAINS[match] : null;
}

// The signed-in student's school (for the page) and its campus numbers; none when signed out.
function campusOf(user) {
  const shortName = user ? schoolFor(user.email) : null;
  const school = shortName ? SCHOOLS[shortName] : null;
  if (!school) return { summary: null, campusContacts: [] };
  const campusContacts = (school.contacts ?? []).map(([section, name, phone]) => ({
    id: `${shortName.toLowerCase()}-${section}-${phone}`,
    section,
    name,
    phone,
  }));
  return { summary: { short_name: shortName, name: school.name }, campusContacts };
}

export async function getEmergencyContacts() {
  // Behave like the real request: with no connection (e.g. DevTools "Offline"), fetch fails.
  if (navigator.onLine === false) throw new TypeError('Failed to fetch');
  const user = await getCurrentUser().catch(() => null);
  const { summary, campusContacts } = campusOf(user);
  const homeCountry = user ? homeCountryFor(user.email) : null;
  return {
    school: summary,
    home_country: homeCountry,
    // #64 (A4): the records the mock admin Consulates page edits, so a save shows here.
    consulate: mockConsulateFor(homeCountry),
    // #64: every consulate for the "All consulates" box, signed in or not.
    consulates: listMockConsulates(),
    featured_country_codes: Object.keys(MOCK_CONSULATES).sort(),
    // last_verified_at stays null: none of the mock numbers has been verified by an admin.
    contacts: [...GENERAL_CONTACTS, ...campusContacts].map((contact) => ({
      ...contact,
      last_verified_at: null,
    })),
  };
}
