import { describe, expect, it } from 'vitest';
import { ARRIVAL_MESSAGES } from './arrivalDate';
import {
  PROFILE_MESSAGES,
  validateHomeCountry,
  validateInternational,
  validateProfileArrival,
  validateSchool,
} from './profile';

const TODAY = '2026-10-23';

describe('Profile validation (#14)', () => {
  it('requires a school', () => {
    expect(validateSchool('')).toBe(PROFILE_MESSAGES.schoolRequired);
    expect(validateSchool('2')).toBe('');
  });

  it('accepts arrival dates within a year either side of today, like onboarding', () => {
    expect(validateProfileArrival('24/08/2026', TODAY)).toEqual({ value: '2026-08-24', error: '' });
    expect(validateProfileArrival('22/10/2027', TODAY)).toEqual({ value: '2027-10-22', error: '' });
  });

  it('rejects a date a year or more away, in either direction', () => {
    expect(validateProfileArrival('23/10/2027', TODAY).error).toBe(
      ARRIVAL_MESSAGES.tooFar('23/10/2027'),
    );
    expect(validateProfileArrival('23/10/2025', TODAY).error).toBe(
      ARRIVAL_MESSAGES.tooLongAgo('23/10/2025'),
    );
  });

  it('rejects empty and badly formatted dates', () => {
    expect(validateProfileArrival('  ', TODAY).error).toBe(PROFILE_MESSAGES.arrivalRequired);
    expect(validateProfileArrival('31/02/2027', TODAY).error).toBe(PROFILE_MESSAGES.arrivalInvalid);
  });

  it('requires a home country picked from the list', () => {
    expect(validateHomeCountry('')).toBe(PROFILE_MESSAGES.countryRequired);
    expect(validateHomeCountry('IN')).toBe('');
  });

  it('requires a Yes or No answer for international', () => {
    expect(validateInternational('')).toBe(PROFILE_MESSAGES.internationalRequired);
    expect(validateInternational('no')).toBe('');
  });
});
