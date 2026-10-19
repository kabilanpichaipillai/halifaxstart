import { readStorage, writeStorage } from '../utils/storage';
import { SEEDED_EMAIL } from './mockAuthApi';

/*
 * #64: in-browser stand-in for the consulate records admins will manage (A4). Every value here is a
 * placeholder (555 numbers, example.org addresses) until Group 6 names the countries and a content
 * owner (Q13); nothing may ship without being verified.
 */
export const MOCK_CONSULATES = {
  IN: {
    country_code: 'IN',
    country_name: 'India',
    office_name: 'High Commission of India',
    city: 'Ottawa',
    address: '100 Example Street, Ottawa, ON',
    phone: '613-555-0150',
    email: 'consular.india@example.org',
    official_url: 'https://example.org/india',
  },
  CN: {
    country_code: 'CN',
    country_name: 'China',
    office_name: 'Consulate General of China',
    city: 'Montréal',
    address: '200 Example Avenue, Montréal, QC',
    phone: '514-555-0160',
    email: 'consular.china@example.org',
    official_url: 'https://example.org/china',
  },
  NG: {
    country_code: 'NG',
    country_name: 'Nigeria',
    office_name: 'High Commission of Nigeria',
    city: 'Ottawa',
    address: '300 Example Road, Ottawa, ON',
    phone: '613-555-0170',
    email: null,
    official_url: 'https://example.org/nigeria',
  },
};

const HOME_COUNTRIES_KEY = 'hfx.mock.homeCountries';

function readHomeCountries() {
  try {
    return JSON.parse(readStorage(localStorage, HOME_COUNTRIES_KEY)) ?? {};
  } catch {
    return {};
  }
}

// Onboarding (#13) will save the real home country. Until then the seeded account is from India so
// the consulate can be tried straight away; other accounts have none (directory link) unless set.
export function homeCountryFor(email) {
  const saved = readHomeCountries();
  if (email in saved) return saved[email];
  return email === SEEDED_EMAIL ? 'IN' : null;
}

/** Test/dev helper: give an account a home country (ISO 3166 alpha-2), or null for none. */
export function setMockHomeCountry(email, countryCode) {
  writeStorage(
    localStorage,
    HOME_COUNTRIES_KEY,
    JSON.stringify({ ...readHomeCountries(), [email]: countryCode }),
  );
}
