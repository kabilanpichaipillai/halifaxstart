import { describe, expect, it } from 'vitest';
import {
  PROFILE_MESSAGES,
  validateHomeCountry,
  validateProfileArrival,
  validateSchool,
} from './profile';

const TODAY = '2026-10-23';

describe('Profile validation (#14)', () => {
  it('requires a school', () => {
    expect(validateSchool('')).toBe(PROFILE_MESSAGES.schoolRequired);
    expect(validateSchool('2')).toBe('');
  });

  it('accepts past dates and dates up to two years ahead', () => {
    expect(validateProfileArrival('24/08/2024', TODAY)).toEqual({ value: '2024-08-24', error: '' });
    expect(validateProfileArrival('22/10/2028', TODAY)).toEqual({ value: '2028-10-22', error: '' });
  });

  it('rejects a date two years or more from today', () => {
    expect(validateProfileArrival('23/10/2028', TODAY).error).toBe(
      PROFILE_MESSAGES.arrivalTooFar('23/10/2028'),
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
});
