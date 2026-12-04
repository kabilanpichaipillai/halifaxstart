/*
 * #63: the numbers that are the same for every student. They ship with the app so the Emergency page
 * always has something to dial, even on a first visit with no connection. Campus rows (security,
 * counselling, health centre, walk-in clinics) come from the API because they change with the school.
 * #181: static data like countries.json, so it lives in src/data (it was in src/emergency).
 */
export const GENERAL_CONTACTS = [
  { id: '911', section: 'emergency', name: 'Police, Fire, Ambulance', phone: '911' },
  {
    id: 'provincial-crisis-line',
    section: 'mental_health',
    name: 'Provincial Crisis Line',
    phone: '888-429-8167',
  },
  { id: '811', section: 'health', name: 'Nurse Line', phone: '811' },
  {
    id: 'halifax-police-non-emergency',
    section: 'police',
    name: 'Halifax Regional Police',
    phone: '902-490-5020',
  },
];
