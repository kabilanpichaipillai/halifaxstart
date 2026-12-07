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
  // #64: the other 12 of the 15 countries Group 6 named, copied from the backend seed
  // (backend/app/seed/data/consulates.json): the office that serves Nova Scotia. Iran has no
  // mission in Canada, so Mexico takes its place.
  BD: {
    country_code: 'BD',
    country_name: 'Bangladesh',
    office_name: "High Commission for the People's Republic of Bangladesh",
    city: 'Ottawa',
    address: '350 Sparks Street, Suite 1100, Ottawa, ON K1R 7S8',
    phone: '613-236-0138',
    email: 'mission.ottawa@mofa.gov.bd',
    official_url: 'https://ottawa.mofa.gov.bd/',
  },
  BR: {
    country_code: 'BR',
    country_name: 'Brazil',
    office_name: 'Consulate General of Brazil in Montréal',
    city: 'Montréal',
    address: '1 Westmount Square, Suite 1700, Montréal, QC H3Z 2P9',
    phone: '514-499-0968',
    email: 'cg.montreal@itamaraty.gov.br',
    official_url: 'https://www.gov.br/mre/pt-br/consulado-montreal',
  },
  FR: {
    country_code: 'FR',
    country_name: 'France',
    office_name: 'Consulate General of France in Moncton and Halifax',
    city: 'Moncton',
    address: '777 Main Street, Suite 700, Moncton, NB E1C 1E9',
    phone: '506-857-4191',
    email: 'info@consulfrance-moncton.org',
    official_url: 'https://moncton.consulfrance.org/',
  },
  MX: {
    country_code: 'MX',
    country_name: 'Mexico',
    office_name: 'Consulate General of Mexico in Montréal',
    city: 'Montréal',
    address: '2055 Peel Street, Suite 1000, Montréal, QC H3A 1V4',
    phone: '514-288-2502',
    email: 'informacionmon@sre.gob.mx',
    official_url: 'https://consulmex.sre.gob.mx/montreal/',
  },
  NP: {
    country_code: 'NP',
    country_name: 'Nepal',
    office_name: 'Embassy of Nepal',
    city: 'Ottawa',
    address: '408 Queen Street, Ottawa, ON K1R 5A7',
    phone: '613-680-5513',
    email: 'nepalembassy@rogers.com',
    official_url: 'https://ca.nepalembassy.gov.np/',
  },
  PK: {
    country_code: 'PK',
    country_name: 'Pakistan',
    office_name: 'Consulate General of Pakistan in Montréal',
    city: 'Montréal',
    address: '3421 Peel Street, Montréal, QC H3A 1W7',
    phone: '514-845-2297',
    email: 'parepmontreal1@mofa.gov.pk',
    official_url: 'https://mofa.gov.pk/montreal',
  },
  PH: {
    country_code: 'PH',
    country_name: 'Philippines',
    office_name: 'Embassy of the Republic of the Philippines',
    city: 'Ottawa',
    address: '30 Murray Street, Ottawa, ON K1N 5M4',
    phone: '613-233-1121',
    email: 'embassyofphilippines@rogers.com',
    official_url: 'https://ottawape.dfa.gov.ph/',
  },
  SA: {
    country_code: 'SA',
    country_name: 'Saudi Arabia',
    office_name: 'Royal Embassy of Saudi Arabia',
    city: 'Ottawa',
    address: '201 Sussex Drive, Ottawa, ON K1N 1K6',
    phone: '613-237-4105',
    email: 'ottcon@mofa.gov.sa',
    official_url: 'https://embassies.mofa.gov.sa/sites/canada/EN/',
  },
  KR: {
    country_code: 'KR',
    country_name: 'South Korea',
    office_name: 'Consulate General of the Republic of Korea in Montréal',
    city: 'Montréal',
    address: '1250 René-Lévesque Boulevard West, Suite 3600, Montréal, QC H3B 4W8',
    phone: '514-845-2555',
    email: 'montreal@mofa.go.kr',
    official_url: 'https://overseas.mofa.go.kr/ca-montreal-en/index.do',
  },
  GB: {
    country_code: 'GB',
    country_name: 'United Kingdom',
    office_name: 'British High Commission',
    city: 'Ottawa',
    address: '140 Sussex Drive, Ottawa, ON K1N 5A2',
    phone: '613-237-1530',
    email: null,
    official_url: 'https://www.gov.uk/world/organisations/british-high-commission-ottawa',
  },
  US: {
    country_code: 'US',
    country_name: 'United States',
    office_name: 'U.S. Consulate General Halifax',
    city: 'Halifax',
    address: "Purdy's Wharf Tower II, 1969 Upper Water Street, Suite 904, Halifax, NS B3J 3R7",
    phone: '902-429-2480',
    email: null,
    official_url: 'https://ca.usembassy.gov/embassy-consulates/halifax/',
  },
  VN: {
    country_code: 'VN',
    country_name: 'Vietnam',
    office_name: 'Embassy of the Socialist Republic of Vietnam',
    city: 'Ottawa',
    address: '55 MacKay Street, Ottawa, ON K1M 2B2',
    phone: '613-236-0772',
    email: 'info@vietnamembassy.ca',
    official_url: 'https://vietnamembassy-canada.ca/',
  },
};

/*
 * #64 (A4): the records as the mock admin Consulates page edits them (mockConsulatesAdminApi.js),
 * kept in this browser. Until an admin saves something they are MOCK_CONSULATES, unverified.
 */
const RECORDS_KEY = 'hfx.mock.consulateRecords';
// What the student Emergency page gets for each consulate; the rest is for admins only.
const PUBLIC_FIELDS = [
  'country_code',
  'country_name',
  'office_name',
  'city',
  'address',
  'phone',
  'email',
  'official_url',
];

const byCountryName = (a, b) => a.country_name.localeCompare(b.country_name, 'en');

function initialRecords() {
  return Object.values(MOCK_CONSULATES)
    .sort(byCountryName)
    .map((consulate, index) => ({
      id: index + 1,
      ...consulate,
      is_active: true,
      last_verified_at: null,
      updated_at: null,
      updated_by_email: null,
    }));
}

export function readConsulateRecords() {
  try {
    return JSON.parse(readStorage(localStorage, RECORDS_KEY)) ?? initialRecords();
  } catch {
    return initialRecords();
  }
}

export function saveConsulateRecords(records) {
  writeStorage(localStorage, RECORDS_KEY, JSON.stringify(records));
}

function toPublic(record) {
  return Object.fromEntries(PUBLIC_FIELDS.map((key) => [key, record[key]]));
}

/** #64: every consulate students may see, by country name, like the API's `consulates` list. */
export function listMockConsulates() {
  return readConsulateRecords()
    .filter((record) => record.is_active)
    .sort(byCountryName)
    .map(toPublic);
}

/** #64: the consulate students from `countryCode` see, or null (they get the directory link). */
export function mockConsulateFor(countryCode) {
  return listMockConsulates().find((consulate) => consulate.country_code === countryCode) ?? null;
}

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
