/*
 * #63: the numbers that are the same for every student. They ship with the app so the Emergency page
 * always has something to dial, even on a first visit with no connection. Campus rows (security,
 * counselling, health centre, walk-in clinics) come from the API because they change with the school.
 */
export const GENERAL_CONTACTS = [
  {
    id: '911',
    section: 'emergency',
    name: '911',
    description: 'Police, fire, ambulance',
    phone: '911',
  },
  {
    id: 'provincial-crisis-line',
    section: 'mental_health',
    name: 'Provincial crisis line',
    description: 'Mental health and addictions, 24 hours',
    phone: '1-888-429-8167',
  },
  {
    id: '811',
    section: 'health',
    name: '811 nurse line',
    description: 'Health advice, 24 hours',
    phone: '811',
  },
  {
    id: 'halifax-police-non-emergency',
    section: 'police',
    name: 'Halifax Regional Police',
    description: 'Non-emergency line',
    phone: '902-490-5020',
  },
];
