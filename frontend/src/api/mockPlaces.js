/*
 * #18: in-browser stand-in for Places (A2). Office address and hours live on the Place, never on
 * the task (Q10). Every value is a placeholder (example addresses, 555 numbers) until the Places
 * admin exists and the content is verified (Q13).
 *
 * operating_hours: one entry per weekday (mon … sun), each a list of {opens, closes} in 24-hour
 * Halifax time; an empty list means closed that day. holiday_closures: [{date, name}].
 */
const WEEKDAY_HOURS = [{ opens: '08:30', closes: '16:00' }];

export const MOCK_PLACES = {
  'service-canada-halifax': {
    name: 'Service Canada Centre',
    address: '1800 Example Street, Halifax, NS',
    phone: '902-555-0170',
    // #55: shown on the visit pack.
    typical_wait_minutes: 30,
    operating_hours: {
      mon: WEEKDAY_HOURS,
      tue: WEEKDAY_HOURS,
      wed: WEEKDAY_HOURS,
      thu: WEEKDAY_HOURS,
      fri: WEEKDAY_HOURS,
      sat: [],
      sun: [],
    },
    holiday_closures: [
      { date: '2026-11-11', name: 'Remembrance Day' },
      { date: '2026-12-25', name: 'Christmas Day' },
      { date: '2026-12-26', name: 'Boxing Day' },
      { date: '2027-01-01', name: "New Year's Day" },
    ],
  },
  'access-nova-scotia': {
    name: 'Access Nova Scotia',
    address: '300 Example Road, Dartmouth, NS',
    phone: '902-555-0171',
    operating_hours: {
      mon: WEEKDAY_HOURS,
      tue: WEEKDAY_HOURS,
      wed: WEEKDAY_HOURS,
      thu: WEEKDAY_HOURS,
      fri: WEEKDAY_HOURS,
      sat: [{ opens: '09:00', closes: '12:00' }],
      sun: [],
    },
    holiday_closures: [
      { date: '2026-11-11', name: 'Remembrance Day' },
      { date: '2026-12-25', name: 'Christmas Day' },
    ],
  },
};
