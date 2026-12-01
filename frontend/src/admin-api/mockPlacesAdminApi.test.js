import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn, logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { createPlace, listPlaces, setPlaceActive, updatePlace } from './mockPlacesAdminApi';
import { listSchools } from './mockSchoolsAdminApi';

const WEEKDAY = [{ opens: '08:30', closes: '16:00' }];
const DETAILS = {
  name: 'Halifax Test Clinic',
  type: 'clinic',
  address: '1 Test Street, Halifax, NS B3J 1A1',
  phone: '902-555-0100',
  website: 'https://example.org/clinic',
  operating_hours: { mon: WEEKDAY, tue: WEEKDAY, wed: [], thu: [], fri: [], sat: [], sun: [] },
  holiday_closures: [{ date: '2026-12-25', name: 'Christmas Day' }],
  typical_wait_minutes: 30,
  school_ids: [],
  notes: 'Bring a health card',
};

const signInAdmin = () =>
  adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });

async function recordNamed(name) {
  return (await listPlaces()).find((row) => row.name === name);
}

describe('mock places admin API (#56, A2)', () => {
  beforeEach(signInAdmin);

  it('lists the starting places by name, none verified yet', async () => {
    const rows = await listPlaces();

    const names = rows.map((row) => row.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
    expect(names).toContain('Access Nova Scotia');
    expect(rows.every((row) => row.is_active && row.last_verified_at === null)).toBe(true);
  });

  it('adds a place, saved as verified by this admin', async () => {
    const saved = await createPlace(DETAILS);

    expect(saved).toMatchObject({
      ...DETAILS,
      slug: 'halifax-test-clinic',
      is_active: true,
      updated_by_email: 'admin@dal.ca',
    });
    expect(saved.last_verified_at).toBe(saved.updated_at);
    await expect(recordNamed('Halifax Test Clinic')).resolves.toEqual(saved);
  });

  it('gives two places with the same name different slugs', async () => {
    await createPlace(DETAILS);

    const second = await createPlace({ ...DETAILS, address: '9 Other Street' });

    expect(second.slug).toBe('halifax-test-clinic-2');
  });

  it('refuses the same name and address in any case', async () => {
    await createPlace(DETAILS);

    await expect(
      createPlace({ ...DETAILS, name: 'HALIFAX TEST CLINIC', address: DETAILS.address.toLowerCase() }),
    ).rejects.toMatchObject({
      status: 409,
      message: 'A place with that name and address already exists',
    });
  });

  it.each([
    ['no name', { name: ' ' }],
    ['an unknown type', { type: 'hospital' }],
    ['a website that is not https', { website: 'http://example.org' }],
    ['hours that close before they open', {
      operating_hours: { ...DETAILS.operating_hours, mon: [{ opens: '17:00', closes: '09:00' }] },
    }],
    ['an unknown school', { school_ids: [9999] }],
  ])('refuses %s', async (_name, changes) => {
    await expect(createPlace({ ...DETAILS, ...changes })).rejects.toMatchObject({ status: 422 });
  });

  it('keeps a school assignment, and an empty one means every school', async () => {
    const [first] = await listSchools();

    const assigned = await createPlace({ ...DETAILS, school_ids: [first.id] });
    const cleared = await updatePlace(assigned.id, { ...DETAILS, school_ids: [] });

    expect(assigned.school_ids).toEqual([first.id]);
    expect(cleared.school_ids).toEqual([]);
  });

  it('edits a place and stamps who saved it, keeping the slug', async () => {
    const saved = await createPlace(DETAILS);

    const edited = await updatePlace(saved.id, { ...DETAILS, name: 'Renamed Clinic' });

    expect(edited).toMatchObject({ name: 'Renamed Clinic', slug: 'halifax-test-clinic' });
    expect(edited.updated_by_email).toBe('admin@dal.ca');
  });

  it('allows an edit to keep its own name and address', async () => {
    const saved = await createPlace(DETAILS);

    await expect(updatePlace(saved.id, DETAILS)).resolves.toMatchObject({ id: saved.id });
  });

  it('refuses an edit that takes another place name and address', async () => {
    await createPlace(DETAILS);
    const other = await createPlace({ ...DETAILS, name: 'Other Clinic' });

    await expect(updatePlace(other.id, DETAILS)).rejects.toMatchObject({ status: 409 });
  });

  it('Save keeps the verified date; Save & mark verified sets it', async () => {
    const [start] = await listPlaces();

    const plain = await updatePlace(start.id, { ...DETAILS, name: 'One' });
    const verified = await updatePlace(start.id, { ...DETAILS, name: 'One', mark_verified: true });

    expect(plain.last_verified_at).toBeNull();
    expect(verified.last_verified_at).toBe(verified.updated_at);
  });

  it('turns a place off and on, and it stays in the list', async () => {
    const [start] = await listPlaces();

    const off = await setPlaceActive(start.id, false);
    const listed = (await listPlaces()).find((row) => row.id === start.id);
    const on = await setPlaceActive(start.id, true);

    expect(off.is_active).toBe(false);
    expect(listed.is_active).toBe(false);
    expect(on.is_active).toBe(true);
  });

  it('says Place not found for an unknown id', async () => {
    await expect(updatePlace(9999, DETAILS)).rejects.toMatchObject({
      status: 404,
      message: 'Place not found',
    });
    await expect(setPlaceActive(9999, true)).rejects.toMatchObject({ status: 404 });
  });

  it('is for admins only', async () => {
    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

    await expect(listPlaces()).rejects.toMatchObject({ status: 403 });
    await expect(createPlace(DETAILS)).rejects.toMatchObject({ status: 403 });
  });
});
