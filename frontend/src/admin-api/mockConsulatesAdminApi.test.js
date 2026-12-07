import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn, logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { getEmergencyContacts } from '../api/mockEmergencyApi';
import {
  createConsulate,
  listConsulates,
  setConsulateActive,
  updateConsulate,
} from './mockConsulatesAdminApi';

const DETAILS = {
  office_name: 'Embassy of Testland',
  city: 'Ottawa',
  address: '1 Test Street, Ottawa, ON K1A 0A1',
  phone: '613-555-0150',
  email: null,
  official_url: 'https://example.org/testland',
};
const BOTSWANA = { country_code: 'BW', country_name: 'Botswana', ...DETAILS };

const signInAdmin = () =>
  adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
const signInStudent = () =>
  logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

async function recordFor(code) {
  return (await listConsulates()).find((row) => row.country_code === code);
}

/** The student's Emergency page data, after the admin signs out. */
async function emergencyAsStudent() {
  await logOut();
  await signInStudent();
  return getEmergencyContacts();
}

describe('mock consulates admin API (#64, A4)', () => {
  beforeEach(signInAdmin);

  it('lists the 15 initial countries by name (AC3)', async () => {
    const rows = await listConsulates();

    const names = rows.map((row) => row.country_name);
    expect(rows).toHaveLength(15);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('adds a consulate, saved as verified by this admin (AC1)', async () => {
    const saved = await createConsulate(BOTSWANA);

    expect(saved).toMatchObject({ ...BOTSWANA, is_active: true, updated_by_email: 'admin@dal.ca' });
    expect(saved.last_verified_at).toBe(saved.updated_at);
    await expect(recordFor('BW')).resolves.toEqual(saved);
  });

  it('refuses a second consulate for a country', async () => {
    await expect(createConsulate({ ...BOTSWANA, country_code: 'IN' })).rejects.toMatchObject({
      status: 409,
    });
  });

  it.each([
    ['Canada', { country_code: 'CA' }],
    ['an unknown country', { country_code: 'ZZ' }],
    ['a website that is not https', { official_url: 'http://example.org' }],
    ['a phone number that cannot be dialled', { phone: 'call us' }],
  ])('refuses %s', async (_name, changes) => {
    await expect(createConsulate({ ...BOTSWANA, ...changes })).rejects.toMatchObject({
      status: 422,
    });
  });

  it('a plain edit keeps the verified date; mark_verified sets it (AC2)', async () => {
    const { id } = await recordFor('IN');

    const plain = await updateConsulate(id, DETAILS);
    expect(plain).toMatchObject({ ...DETAILS, country_code: 'IN', last_verified_at: null });

    const verified = await updateConsulate(id, { ...DETAILS, mark_verified: true });
    expect(verified.last_verified_at).toBe(verified.updated_at);
  });

  it('is a 404 for a consulate that does not exist', async () => {
    await expect(updateConsulate(999, DETAILS)).rejects.toMatchObject({ status: 404 });
    await expect(setConsulateActive(999, true)).rejects.toMatchObject({ status: 404 });
  });

  it('is for admins only', async () => {
    await logOut();
    await expect(listConsulates()).rejects.toMatchObject({ status: 401 });

    await signInStudent();
    await expect(listConsulates()).rejects.toMatchObject({ status: 403 });
  });

  it('an edit shows on the student Emergency page (AC4)', async () => {
    const { id } = await recordFor('IN');
    await updateConsulate(id, { ...DETAILS, phone: '613-555-0199' });

    const { consulate, consulates } = await emergencyAsStudent();

    expect(consulate.phone).toBe('613-555-0199');
    expect(consulates.find((row) => row.country_code === 'IN').phone).toBe('613-555-0199');
  });

  it('a turned off consulate leaves the student Emergency page (AC4)', async () => {
    const { id } = await recordFor('IN');
    await setConsulateActive(id, false);

    const { consulate, consulates } = await emergencyAsStudent();

    expect(consulate).toBeNull();
    expect(consulates.map((row) => row.country_code)).not.toContain('IN');
  });

  it('never sends admin-only fields to students', async () => {
    const { id } = await recordFor('IN');
    await updateConsulate(id, DETAILS);

    const { consulate } = await emergencyAsStudent();

    expect(Object.keys(consulate).sort()).toEqual(Object.keys({ ...BOTSWANA }).sort());
  });
});
