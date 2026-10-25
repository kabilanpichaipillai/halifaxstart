import { ARRIVAL_MESSAGES, validateArrivalDate } from './arrivalDate';

// #14: the same rules as onboarding (#13) and the backend, so an edit the page accepts is never
// refused by PATCH /api/v1/onboarding (arrival within a year either side of today).
export const PROFILE_MESSAGES = {
  schoolRequired: 'Choose your school.',
  arrivalRequired: 'Enter your arrival date.',
  arrivalInvalid: ARRIVAL_MESSAGES.invalid,
  countryRequired: 'Pick your home country from the list.',
  internationalRequired: 'Choose Yes or No.',
};

export function validateSchool(schoolId) {
  return schoolId ? '' : PROFILE_MESSAGES.schoolRequired;
}

/** Checks the typed DD/MM/YYYY text; returns the ISO date when valid, else an error message. */
export function validateProfileArrival(text, today) {
  if (text.trim() === '') return { value: '', error: PROFILE_MESSAGES.arrivalRequired };
  return validateArrivalDate(text, today);
}

export function validateHomeCountry(code) {
  return code ? '' : PROFILE_MESSAGES.countryRequired;
}

export function validateInternational(choice) {
  return choice ? '' : PROFILE_MESSAGES.internationalRequired;
}
