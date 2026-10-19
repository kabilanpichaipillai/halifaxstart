import { GENERAL_CONTACTS } from '../emergency/generalContacts';
import { getCurrentUser, SEEDED_EMAIL } from './mockAuthApi';

/*
 * In-browser stand-in for GET /api/v1/emergency (see httpEmergencyApi.js) until the backend and
 * admin content (A10) exist. Numbers in the 902-555-01xx range are placeholders waiting on Group 6
 * naming a content owner (Q13); every number must be verified before release.
 */

const SCHOOLS = {
  DAL: {
    name: 'Dalhousie University',
    contacts: [
      ['campus_security', 'Dalhousie Security', '24 hours', '902-494-4109'],
      ['mental_health', 'Campus counselling', 'Student Health & Wellness', '902-494-2171'],
      ['health', 'Campus health centre', 'Student Health & Wellness', '902-494-2171'],
      ['health', 'Walk-in clinic', 'Nearest to campus', '902-555-0101'],
    ],
  },
  SMU: {
    name: "Saint Mary's University",
    contacts: [
      ['campus_security', "Saint Mary's Security", '24 hours', '902-555-0120'],
      ['mental_health', 'Campus counselling', 'Call for hours', '902-555-0121'],
      ['health', 'Campus health centre', 'Call for hours', '902-555-0122'],
      ['health', 'Walk-in clinic', 'Nearest to campus', '902-555-0123'],
    ],
  },
  MSVU: {
    name: 'Mount Saint Vincent University',
    contacts: [
      ['campus_security', 'MSVU Security', '24 hours', '902-555-0130'],
      ['mental_health', 'Campus counselling', 'Call for hours', '902-555-0131'],
      ['health', 'Campus health centre', 'Call for hours', '902-555-0132'],
      ['health', 'Walk-in clinic', 'Nearest to campus', '902-555-0133'],
    ],
  },
  NSCC: {
    name: 'Nova Scotia Community College',
    contacts: [
      ['campus_security', 'NSCC Security', '24 hours', '902-555-0140'],
      ['mental_health', 'Campus counselling', 'Call for hours', '902-555-0141'],
      ['health', 'Campus health centre', 'Call for hours', '902-555-0142'],
      ['health', 'Walk-in clinic', 'Nearest to campus', '902-555-0143'],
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

export async function getEmergencyContacts() {
  // Behave like the real request: with no connection (e.g. DevTools "Offline"), fetch fails.
  if (navigator.onLine === false) throw new TypeError('Failed to fetch');
  const user = await getCurrentUser().catch(() => null);
  const shortName = user ? schoolFor(user.email) : null;
  const school = shortName ? SCHOOLS[shortName] : null;

  const campusContacts = (school?.contacts ?? []).map(([section, name, description, phone]) => ({
    id: `${shortName.toLowerCase()}-${section}-${phone}`,
    section,
    name,
    description,
    phone,
  }));
  return {
    school: school ? { short_name: shortName, name: school.name } : null,
    // last_verified_at stays null: none of the mock numbers has been verified by an admin.
    contacts: [...GENERAL_CONTACTS, ...campusContacts].map((contact) => ({
      ...contact,
      last_verified_at: null,
    })),
  };
}
