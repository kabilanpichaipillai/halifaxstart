import { addYears, formatDisplayDate, parseDisplayDate } from '../utils/dates';
import { ARRIVAL_MESSAGES } from './arrivalDate';

// #14 UI brief: on Profile the arrival date may be up to two years ahead. Onboarding and the
// backend allow one year either side (validation/arrivalDate.js), so align these before #14 saves.
export const PROFILE_ARRIVAL_MAX_YEARS = 2;

export const PROFILE_MESSAGES = {
  schoolRequired: 'Choose your school.',
  arrivalRequired: 'Enter your arrival date.',
  arrivalInvalid: ARRIVAL_MESSAGES.invalid,
  arrivalTooFar: (before) =>
    `That date is more than two years away. Check the year, or pick a date before ${before}.`,
  countryRequired: 'Pick your home country from the list.',
};

/** Latest allowed arrival date (exclusive), as an ISO date. */
export function latestProfileArrival(today) {
  return addYears(today, PROFILE_ARRIVAL_MAX_YEARS);
}

export function validateSchool(schoolId) {
  return schoolId ? '' : PROFILE_MESSAGES.schoolRequired;
}

/** Checks the typed DD/MM/YYYY text; returns the ISO date when valid, else an error message. */
export function validateProfileArrival(text, today) {
  if (text.trim() === '') return { value: '', error: PROFILE_MESSAGES.arrivalRequired };
  const iso = parseDisplayDate(text);
  if (!iso) return { value: '', error: PROFILE_MESSAGES.arrivalInvalid };
  const before = latestProfileArrival(today);
  if (iso >= before) return { value: '', error: PROFILE_MESSAGES.arrivalTooFar(formatDisplayDate(before)) };
  return { value: iso, error: '' };
}

export function validateHomeCountry(code) {
  return code ? '' : PROFILE_MESSAGES.countryRequired;
}
