import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { readStorage, writeStorage } from '../utils/storage';
import { addressError, wantsSuggestions } from '../validation/address';
import { UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';

// In-browser stand-in for the address endpoints (see httpAddressApi.js), kept per student in
// this browser. Suggestions come from a few Halifax addresses instead of the real geocoder.
const STORAGE_KEY = 'hfx.mock.address';
const MAX_SUGGESTIONS = 5;
const HALIFAX_ADDRESSES = [
  '1234 Barrington Street, Halifax, NS B3J 1Y9',
  '1590 Barrington Street, Halifax, NS B3J 1Z6',
  '923 Robie Street, Halifax, NS B3H 3C3',
  '5850 University Avenue, Halifax, NS B3K 6R8',
  '1489 Hollis Street, Halifax, NS B3J 3M5',
  '6299 South Street, Halifax, NS B3H 4R2',
  '5640 Spring Garden Road, Halifax, NS B3J 1H1',
  '166 Bluewater Road, Bedford, NS B4B 1G9',
  '45 Alderney Drive, Dartmouth, NS B2Y 2N6',
];

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  return email;
}

function store(email, address) {
  writeStorage(localStorage, STORAGE_KEY, JSON.stringify({ ...readAll(), [email]: address }));
}

export async function getAddress() {
  return readAll()[signedInEmail()] ?? null;
}

export async function saveAddress(address) {
  const email = signedInEmail();
  const problem = addressError(address);
  if (problem) throw new ApiError(UNPROCESSABLE, problem);
  store(email, address.trim());
  return address.trim();
}

export async function clearAddress() {
  store(signedInEmail(), null);
  return null;
}

export async function suggestAddresses(query) {
  signedInEmail();
  if (!wantsSuggestions(query)) throw new ApiError(UNPROCESSABLE, 'Type at least 3 characters');
  const needle = query.trim().toLowerCase();
  return HALIFAX_ADDRESSES.filter((address) => address.toLowerCase().includes(needle)).slice(
    0,
    MAX_SUGGESTIONS,
  );
}
