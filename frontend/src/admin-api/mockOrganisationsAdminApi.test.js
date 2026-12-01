import { beforeEach, describe, expect, it } from 'vitest';
import { resetMockSchools } from './mockSchoolsAdminApi';
import {
  createInvite,
  createOrganisation,
  listOrganisations,
  resetMockOrganisations,
  updateOrganisation,
} from './mockOrganisationsAdminApi';

const NEW_ORG = { name: 'Test Society', school_id: 1, type: 'other', is_verified: false };

describe('mockOrganisationsAdminApi', () => {
  beforeEach(() => {
    resetMockOrganisations();
    resetMockSchools();
  });

  it('lists the three seeded organisations', async () => {
    expect(await listOrganisations()).toHaveLength(3);
  });

  it('adds an organisation with its school name', async () => {
    const org = await createOrganisation(NEW_ORG);
    expect(org.school_name).toBe('Dalhousie University');
    expect(await listOrganisations()).toHaveLength(4);
  });

  it('rejects an organisation with no name', async () => {
    await expect(createOrganisation({ ...NEW_ORG, name: '' })).rejects.toMatchObject({ status: 422 });
  });

  it('rejects an unknown type or school', async () => {
    await expect(createOrganisation({ ...NEW_ORG, type: 'club' })).rejects.toMatchObject({ status: 422 });
    await expect(createOrganisation({ ...NEW_ORG, school_id: 99 })).rejects.toMatchObject({ status: 422 });
  });

  it('rejects a repeated name at the same school, ignoring case', async () => {
    await expect(
      createOrganisation({ ...NEW_ORG, name: 'dalhousie student union' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('allows the same name at another school', async () => {
    await expect(
      createOrganisation({ ...NEW_ORG, name: 'Dalhousie Student Union', school_id: 2 }),
    ).resolves.toMatchObject({ school_id: 2 });
  });

  it('saves edits, including Verified', async () => {
    const [first] = await listOrganisations();
    await updateOrganisation(first.id, { ...first, name: 'Renamed', is_verified: false });
    const saved = (await listOrganisations()).find((o) => o.id === first.id);
    expect(saved.name).toBe('Renamed');
    expect(saved.is_verified).toBe(false);
  });

  it('creates an invite link that expires in seven days', async () => {
    const invite = await createInvite(1, 'new@dal.ca');
    expect(invite.invite_url).toContain('/signup?invite=');
    const days = (new Date(invite.expires_at) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('refuses a bad email or an unknown organisation', async () => {
    await expect(createInvite(1, 'nope')).rejects.toMatchObject({ status: 422 });
    await expect(createInvite(99, 'a@b.ca')).rejects.toMatchObject({ status: 404 });
  });
});
