import COUNTRIES from '../data/countries.json';
import { DOMESTIC_COUNTRY_CODE } from '../emergency/consulate';

// #64 (A4): the same rules as backend/app/schemas/admin_consulates.py, so most mistakes are
// caught before saving. The limits are the database column lengths.
const LIMITS = { office_name: 255, city: 100, address: 255, phone: 30, email: 255, url: 500 };
const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]*$/;
const MIN_PHONE_DIGITS = 3;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// https only, so the student page can always open the link safely.
const WEBSITE_PATTERN = /^https:\/\/[^\s/]+\.\S+$/;
const COUNTRY_CODES = new Set(COUNTRIES.map((country) => country.code));

function required(value, limit, label) {
  const text = (value ?? '').trim();
  if (!text) return `Enter the ${label}.`;
  if (text.length > limit) return `Keep the ${label} to ${limit} characters.`;
  return null;
}

function phoneError(value) {
  const phone = (value ?? '').trim();
  const digits = phone.replace(/\D/g, '').length;
  if (!PHONE_PATTERN.test(phone) || digits < MIN_PHONE_DIGITS || phone.length > LIMITS.phone) {
    return 'Enter a phone number students can dial, e.g. 613-555-0150.';
  }
  return null;
}

function emailError(value) {
  const email = (value ?? '').trim();
  if (!email) return null;
  return EMAIL_PATTERN.test(email) && email.length <= LIMITS.email
    ? null
    : 'Enter an email address like consular@example.org, or leave it empty.';
}

function websiteError(value) {
  const url = (value ?? '').trim();
  return WEBSITE_PATTERN.test(url) && url.length <= LIMITS.url
    ? null
    : 'Enter the official website, starting with https://';
}

function countryError(code) {
  if (code === DOMESTIC_COUNTRY_CODE) return 'Canadian students have no foreign consulate.';
  return COUNTRY_CODES.has(code) ? null : 'Pick a country from the list.';
}

/** `{field: message}` for every problem in the form; empty when it can be saved. */
export function validateConsulate(form) {
  const errors = {
    country_code: countryError(form.country_code),
    office_name: required(form.office_name, LIMITS.office_name, 'office name'),
    city: required(form.city, LIMITS.city, 'city'),
    address: required(form.address, LIMITS.address, 'address'),
    phone: phoneError(form.phone),
    email: emailError(form.email),
    official_url: websiteError(form.official_url),
  };
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}
