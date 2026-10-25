import { describe, expect, it } from 'vitest';
import { formatTime, hoursToday, upcomingClosures } from './places';

const OFFICE = {
  operating_hours: {
    mon: [{ opens: '08:30', closes: '16:00' }],
    tue: [{ opens: '08:30', closes: '12:00' }, { opens: '13:00', closes: '16:30' }],
    wed: [{ opens: '08:30', closes: '16:00' }],
    thu: [{ opens: '08:30', closes: '16:00' }],
    fri: [{ opens: '08:30', closes: '16:00' }],
    sat: [{ opens: '09:00', closes: '12:00' }],
    sun: [],
  },
  holiday_closures: [
    { date: '2026-12-25', name: 'Christmas Day' },
    { date: '2026-11-11', name: 'Remembrance Day' },
    { date: '2026-12-26', name: 'Boxing Day' },
    { date: '2027-01-01', name: "New Year's Day" },
    { date: '2026-10-12', name: 'Thanksgiving' },
  ],
};

describe('formatTime', () => {
  it('uses a 12-hour clock with am/pm', () => {
    expect(formatTime('08:30')).toBe('8:30 am');
    expect(formatTime('16:00')).toBe('4:00 pm');
    expect(formatTime('12:00')).toBe('12:00 pm');
    expect(formatTime('00:15')).toBe('12:15 am');
  });
});

describe('hoursToday (Halifax calendar date)', () => {
  it("shows the day's opening hours", () => {
    // 26 Oct 2026 is a Monday, 31 Oct a Saturday.
    expect(hoursToday(OFFICE, '2026-10-26')).toBe('8:30 am – 4:00 pm');
    expect(hoursToday(OFFICE, '2026-10-31')).toBe('9:00 am – 12:00 pm');
  });

  it('lists a split day in order', () => {
    expect(hoursToday(OFFICE, '2026-10-27')).toBe('8:30 am – 12:00 pm, 1:00 pm – 4:30 pm');
  });

  it('says closed on a day without hours', () => {
    expect(hoursToday(OFFICE, '2026-11-01')).toBe('Closed today');
  });

  it('says closed, and why, on a holiday', () => {
    // Wednesday, but Remembrance Day.
    expect(hoursToday(OFFICE, '2026-11-11')).toBe('Closed today (Remembrance Day)');
  });
});

describe('upcomingClosures', () => {
  it('lists the next three from today, earliest first, with the weekday', () => {
    expect(upcomingClosures(OFFICE, '2026-10-23')).toEqual([
      { date: '2026-11-11', label: 'Wed 11 Nov · Remembrance Day' },
      { date: '2026-12-25', label: 'Fri 25 Dec · Christmas Day' },
      { date: '2026-12-26', label: 'Sat 26 Dec · Boxing Day' },
    ]);
  });

  it('includes a closure today, skips past ones, and adds the year when it differs', () => {
    expect(upcomingClosures(OFFICE, '2026-12-26').map((c) => c.label)).toEqual([
      'Sat 26 Dec · Boxing Day',
      "Fri 1 Jan 2027 · New Year's Day",
    ]);
  });

  it('is empty when nothing is coming up', () => {
    expect(upcomingClosures(OFFICE, '2027-02-01')).toEqual([]);
  });
});
