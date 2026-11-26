import { describe, expect, it } from 'vitest';
import { DAYS, PLACE_TYPES, toPlacePayload, validatePlace } from './place';

const WEEKDAY = [{ opens: '08:30', closes: '16:00' }];
const GOOD = {
  name: 'Halifax Test Clinic',
  type: 'clinic',
  address: '1 Test Street, Halifax, NS B3J 1A1',
  phone: '902-555-0100',
  website: 'https://example.org/clinic',
  typical_wait_minutes: '30',
  notes: 'Bring a health card',
  operating_hours: { mon: WEEKDAY, tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
  holiday_closures: [{ date: '2026-12-25', name: 'Christmas Day' }],
};

describe('place validation (#56, A2)', () => {
  it('offers the ten place types and the seven days', () => {
    expect(PLACE_TYPES.map((type) => type.value)).toEqual([
      'service_canada',
      'access_nova_scotia',
      'bank',
      'clinic',
      'school_office',
      'tax_clinic',
      'campus',
      'grocery',
      'pharmacy',
      'other',
    ]);
    expect(DAYS.map((day) => day.key)).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  });

  it('accepts a complete place', () => {
    expect(validatePlace(GOOD)).toEqual({});
  });

  it('only needs the name, type and address', () => {
    const errors = validatePlace({ name: '', type: '', address: ' ' });

    expect(Object.keys(errors).sort()).toEqual(['address', 'name', 'type']);
  });

  it.each([
    ['a long name', { name: 'x'.repeat(256) }, 'name'],
    ['an unknown type', { type: 'hospital' }, 'type'],
    ['a phone that cannot be dialled', { phone: 'call us' }, 'phone'],
    ['a website that is not https', { website: 'http://example.org' }, 'website'],
    ['a negative wait', { typical_wait_minutes: '-1' }, 'typical_wait_minutes'],
    ['a wait of 601 minutes', { typical_wait_minutes: '601' }, 'typical_wait_minutes'],
    ['a wait that is not a whole number', { typical_wait_minutes: '2.5' }, 'typical_wait_minutes'],
    ['long notes', { notes: 'x'.repeat(2001) }, 'notes'],
  ])('refuses %s', (_name, changes, field) => {
    expect(validatePlace({ ...GOOD, ...changes })[field]).toBeTruthy();
  });

  it('leaves phone, website, wait and notes empty without complaint', () => {
    const empty = { phone: '', website: '', typical_wait_minutes: '', notes: '' };

    expect(validatePlace({ ...GOOD, ...empty })).toEqual({});
  });

  it.each([
    ['opening after closing', [{ opens: '17:00', closes: '09:00' }]],
    ['opening when it closes', [{ opens: '09:00', closes: '09:00' }]],
    ['a missing time', [{ opens: '', closes: '09:00' }]],
    [
      'overlapping periods',
      [
        { opens: '08:00', closes: '12:00' },
        { opens: '11:00', closes: '13:00' },
      ],
    ],
  ])('refuses %s in the opening hours', (_name, monday) => {
    const hours = { ...GOOD.operating_hours, mon: monday };

    expect(validatePlace({ ...GOOD, operating_hours: hours }).hours).toMatch(/Monday/);
  });

  it('allows a day split in two', () => {
    const split = [
      { opens: '08:00', closes: '12:00' },
      { opens: '13:00', closes: '16:30' },
    ];

    expect(validatePlace({ ...GOOD, operating_hours: { ...GOOD.operating_hours, mon: split } })).toEqual({});
  });

  it.each([
    ['a date that does not exist', [{ date: '2026-02-30', name: 'Nope' }]],
    ['no date', [{ date: '', name: 'Nope' }]],
    ['no name', [{ date: '2026-12-25', name: ' ' }]],
    [
      'the same date twice',
      [
        { date: '2026-12-25', name: 'Christmas Day' },
        { date: '2026-12-25', name: 'Again' },
      ],
    ],
  ])('refuses %s in the holiday closures', (_name, closures) => {
    expect(validatePlace({ ...GOOD, holiday_closures: closures }).holidays).toBeTruthy();
  });
});

describe('place payload (#56, A2)', () => {
  it('trims, turns blanks into null and the wait into a number', () => {
    const payload = toPlacePayload({
      ...GOOD,
      name: ' Halifax Test Clinic ',
      phone: ' ',
      website: '',
      notes: '',
      typical_wait_minutes: ' 30 ',
      school_ids: [2, 1],
    });

    expect(payload).toMatchObject({
      name: 'Halifax Test Clinic',
      phone: null,
      website: null,
      notes: null,
      typical_wait_minutes: 30,
      school_ids: [2, 1],
    });
  });

  it('sends every day, periods earliest first, and holidays earliest first', () => {
    const payload = toPlacePayload({
      ...GOOD,
      operating_hours: {
        mon: [
          { opens: '13:00', closes: '16:00' },
          { opens: '08:00', closes: '12:00' },
        ],
      },
      holiday_closures: [
        { date: '2027-01-01', name: "New Year's Day" },
        { date: '2026-11-11', name: 'Remembrance Day' },
      ],
    });

    expect(Object.keys(payload.operating_hours)).toEqual(DAYS.map((day) => day.key));
    expect(payload.operating_hours.mon.map((p) => p.opens)).toEqual(['08:00', '13:00']);
    expect(payload.operating_hours.tue).toEqual([]);
    expect(payload.holiday_closures.map((h) => h.date)).toEqual(['2026-11-11', '2027-01-01']);
  });

  it('has no school list when none is given', () => {
    expect(toPlacePayload(GOOD).school_ids).toEqual([]);
  });
});
