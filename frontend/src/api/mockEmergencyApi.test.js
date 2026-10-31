import { describe, expect, it } from 'vitest';
import { getEmergencyContacts } from './mockEmergencyApi';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from './mockAuthApi';
import { setMockHomeCountry } from './mockConsulates';

const campusSecurity = ({ contacts }) => contacts.filter((c) => c.section === 'campus_security');

describe('mock emergency API', () => {
  it('returns only the general numbers when signed out', async () => {
    await logOut();

    const result = await getEmergencyContacts();

    expect(result.school).toBeNull();
    expect(campusSecurity(result)).toEqual([]);
    expect(result.contacts.map((c) => c.section)).toEqual(
      expect.arrayContaining(['emergency', 'mental_health', 'health', 'police']),
    );
  });

  it('adds the signed-in student’s campus numbers, with a verified date field', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

    const result = await getEmergencyContacts();

    expect(result.school).toEqual({ short_name: 'DAL', name: 'Dalhousie University' });
    expect(campusSecurity(result)).toHaveLength(1);
    for (const contact of result.contacts) expect(contact).toHaveProperty('last_verified_at');
  });

  it('returns the consulate for the student’s home country, or null', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    expect(await getEmergencyContacts()).toMatchObject({
      home_country: 'IN',
      consulate: { country_code: 'IN', office_name: 'High Commission of India' },
    });

    setMockHomeCountry(SEEDED_EMAIL, 'FR');
    expect(await getEmergencyContacts()).toMatchObject({ home_country: 'FR', consulate: null });

    await logOut();
    expect(await getEmergencyContacts()).toMatchObject({ home_country: null, consulate: null });
  });

  it('has no campus numbers for a student whose school is unknown', async () => {
    await signUp({ email: 'someone@gmail.com', password: 'abcd1234' });

    const result = await getEmergencyContacts();

    expect(result.school).toBeNull();
    expect(campusSecurity(result)).toEqual([]);
  });
});
