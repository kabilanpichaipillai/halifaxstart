import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSchool,
  listSchools,
  resetMockSchools,
  setSchoolActive,
  updateSchool,
} from './mockSchoolsAdminApi';

const NEW_SCHOOL = {
  name: 'Test College',
  short_name: 'TEST',
  city: 'Halifax',
  website: 'https://test.ca',
  includes_transit_pass: false,
  is_active: true,
};

describe('mockSchoolsAdminApi', () => {
  beforeEach(() => {
    resetMockSchools();
  });

  it('lists the five seeded schools', async () => {
    const schools = await listSchools();
    expect(schools).toHaveLength(5);
  });

  it('adds a school to the list', async () => {
    await createSchool(NEW_SCHOOL);
    const schools = await listSchools();
    expect(schools).toHaveLength(6);
    expect(schools.some((s) => s.short_name === 'TEST')).toBe(true);
  });

  it('rejects a school with no name', async () => {
    await expect(
      createSchool({ ...NEW_SCHOOL, name: '' }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('rejects a short name that already exists, ignoring case', async () => {
    await expect(
      createSchool({ ...NEW_SCHOOL, short_name: 'dal' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('saves edits, including the Active flag', async () => {
    const [first] = await listSchools();
    await updateSchool(first.id, { ...first, city: 'Dartmouth', is_active: false });
    const saved = (await listSchools()).find((s) => s.id === first.id);
    expect(saved.city).toBe('Dartmouth');
    expect(saved.is_active).toBe(false);
  });

  it('switches a school off and back on', async () => {
    const [first] = await listSchools();
    await setSchoolActive(first.id, false);
    expect((await listSchools()).find((s) => s.id === first.id).is_active).toBe(false);
    await setSchoolActive(first.id, true);
    expect((await listSchools()).find((s) => s.id === first.id).is_active).toBe(true);
  });
});