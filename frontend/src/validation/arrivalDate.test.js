import { describe, expect, it } from 'vitest';
import { ARRIVAL_MESSAGES, validateArrivalDate } from './arrivalDate';
import { addYears, parseDisplayDate, todayInHalifax } from '../utils/dates';

// The wireframe example: today is 20 August 2026.
const TODAY = '2026-08-20';

describe('validateArrivalDate', () => {
  it('accepts a future date (not arrived yet) and a past one (signed up after landing)', () => {
    expect(validateArrivalDate('24/08/2026', TODAY)).toEqual({ value: '2026-08-24', error: '' });
    expect(validateArrivalDate('01/05/2026', TODAY)).toEqual({ value: '2026-05-01', error: '' });
    expect(validateArrivalDate('20/08/2026', TODAY).value).toBe('2026-08-20');
  });

  it('accepts single-digit day and month', () => {
    expect(validateArrivalDate('4/8/2026', TODAY).value).toBe('2026-08-04');
  });

  it('treats empty input as unanswered, not as an error', () => {
    expect(validateArrivalDate('  ', TODAY)).toEqual({ value: '', error: '' });
  });

  it('rejects dates that do not exist or are not DD/MM/YYYY', () => {
    for (const text of ['31/02/2026', '2026-08-24', '24/13/2026', '24/08/26', 'soon']) {
      expect(validateArrivalDate(text, TODAY)).toEqual({ value: '', error: ARRIVAL_MESSAGES.invalid });
    }
  });

  it('rejects dates a year or more away, naming the last allowed day', () => {
    expect(validateArrivalDate('24/08/2028', TODAY).error).toBe(
      'That date is more than a year away. Check the year, or pick a date before 20/08/2027.',
    );
    expect(validateArrivalDate('20/08/2027', TODAY).value).toBe('');
    expect(validateArrivalDate('19/08/2027', TODAY).value).toBe('2027-08-19');
  });

  it('rejects dates a year or more ago', () => {
    expect(validateArrivalDate('20/08/2025', TODAY).error).toBe(
      'That date is more than a year ago. Check the year, or pick a date after 20/08/2025.',
    );
    expect(validateArrivalDate('21/08/2025', TODAY).value).toBe('2025-08-21');
  });
});

describe('date helpers', () => {
  it('moves 29 February to 28 February in a non-leap year', () => {
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
  });

  it('works out today in Halifax, not in the device time zone', () => {
    // 02:30 UTC on 21 August is still 23:30 on 20 August in Halifax (ADT, UTC-3).
    expect(todayInHalifax(new Date('2026-08-21T02:30:00Z'))).toBe('2026-08-20');
    expect(todayInHalifax(new Date('2026-08-21T03:30:00Z'))).toBe('2026-08-21');
  });

  it('parses DD/MM/YYYY into an ISO date', () => {
    expect(parseDisplayDate(' 24/08/2026 ')).toBe('2026-08-24');
    expect(parseDisplayDate('29/02/2027')).toBeNull();
  });
});
