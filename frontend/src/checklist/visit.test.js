import { describe, expect, it } from 'vitest';
import { dayHours, dayHoursText, transitDirectionsUrl, waitText } from './visit';

// #55 visit pack helpers.
const OFFICE = {
  operating_hours: {
    mon: [{ opens: '08:30', closes: '16:00' }],
    tue: [{ opens: '08:30', closes: '12:00' }, { opens: '13:00', closes: '16:30' }],
    wed: [],
    thu: [],
    fri: [],
    sat: [],
    sun: [],
  },
  holiday_closures: [{ date: '2026-12-28', name: 'Boxing Day (observed)' }],
};

describe('dayHours: one Halifax day of a Place, like the backend', () => {
  it('gives the weekday periods', () => {
    // 30 Nov 2026 is a Monday.
    expect(dayHours(OFFICE, '2026-11-30')).toEqual({
      date: '2026-11-30',
      periods: [{ opens: '08:30', closes: '16:00' }],
      holiday: null,
    });
  });

  it('a holiday is closed and names the holiday', () => {
    // 28 Dec 2026 is a Monday too.
    expect(dayHours(OFFICE, '2026-12-28')).toEqual({
      date: '2026-12-28',
      periods: [],
      holiday: 'Boxing Day (observed)',
    });
  });

  it('a day with no hours is closed', () => {
    expect(dayHours(OFFICE, '2026-12-02').periods).toEqual([]);
  });
});

describe('dayHoursText', () => {
  it.each([
    [{ periods: [{ opens: '08:30', closes: '16:00' }], holiday: null }, '8:30 am – 4:00 pm'],
    [
      {
        periods: [
          { opens: '08:30', closes: '12:00' },
          { opens: '13:00', closes: '16:30' },
        ],
        holiday: null,
      },
      '8:30 am – 12:00 pm, 1:00 pm – 4:30 pm',
    ],
    [{ periods: [], holiday: 'Christmas Day' }, 'Closed (Christmas Day)'],
    [{ periods: [], holiday: null }, 'Closed'],
  ])('%j reads %s', (day, text) => {
    expect(dayHoursText(day)).toBe(text);
  });
});

describe('transitDirectionsUrl (Q15: the phone maps app, by bus)', () => {
  it('starts from the campus when there is one', () => {
    const url = new URL(
      transitDirectionsUrl({ origin: 'Dalhousie University, Halifax', destination: '1 Main St' }),
    );

    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('Dalhousie University, Halifax');
    expect(url.searchParams.get('destination')).toBe('1 Main St');
    expect(url.searchParams.get('travelmode')).toBe('transit');
  });

  it('leaves the start to the maps app (where the student is) without a campus', () => {
    const url = new URL(transitDirectionsUrl({ origin: null, destination: '1 Main St' }));

    expect(url.searchParams.has('origin')).toBe(false);
    expect(url.searchParams.get('destination')).toBe('1 Main St');
  });
});

describe('waitText', () => {
  it.each([
    [null, null],
    [1, 'About 1 minute'],
    [30, 'About 30 minutes'],
  ])('%j minutes reads %j', (minutes, text) => {
    expect(waitText(minutes)).toBe(text);
  });
});
