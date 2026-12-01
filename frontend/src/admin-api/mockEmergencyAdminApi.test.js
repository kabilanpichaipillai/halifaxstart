import { beforeEach, describe, expect, it } from 'vitest';
import {
  createContact,
  listContacts,
  resetMockEmergency,
  setContactActive,
  updateContact,
} from './mockEmergencyAdminApi';

// A10, #118/#162: the stand-in follows the same rules as the backend.
const VALID = { section: 'health', name: 'Walk-in clinic', phone: '902-555-0100', school_id: null, sort_order: 0 };

describe('mock admin Emergency contacts API', () => {
  beforeEach(() => resetMockEmergency());

  it('lists the page order: sections in turn, Halifax-wide rows before a school’s', async () => {
    const rows = await listContacts();

    expect(rows.map((r) => r.section)).toEqual([
      'emergency',
      'campus_security',
      'mental_health',
      'health',
      'health',
      'health',
      'police',
    ]);
    expect(rows.filter((r) => r.section === 'health').map((r) => r.school_id)).toEqual([null, null, 1]);
  });

  // #180: pins the sort before it is rewritten as a list of keys.
  it('orders rows in one section and audience by sort order, then by when they were added', async () => {
    await createContact({ ...VALID, name: 'First at order 1', sort_order: 1 });
    await createContact({ ...VALID, name: 'Top of the section', sort_order: 0 });
    await createContact({ ...VALID, name: 'Second at order 1', sort_order: 1 });

    const rows = await listContacts();

    const halifaxHealth = rows.filter((r) => r.section === 'health' && r.school_id === null);
    expect(halifaxHealth.map((r) => r.name)).toEqual([
      'Top of the section',
      '811 health line',
      'First at order 1',
      'Second at order 1',
      'Old walk-in clinic',
    ]);
  });

  it('saves a new number as verified and makes its slug', async () => {
    const created = await createContact(VALID);

    expect(created.slug).toBe('walk-in-clinic');
    expect(created.is_active).toBe(true);
    expect(created.last_verified_at).toBeTruthy();
    expect((await createContact(VALID)).slug).toBe('walk-in-clinic-2');
  });

  it('refuses a blank name, a bad phone, an unknown section or school, a bad order', async () => {
    await expect(createContact({ ...VALID, name: '  ' })).rejects.toMatchObject({ status: 422 });
    await expect(createContact({ ...VALID, phone: '12' })).rejects.toMatchObject({ status: 422 });
    await expect(createContact({ ...VALID, phone: 'abc-defg' })).rejects.toMatchObject({ status: 422 });
    await expect(createContact({ ...VALID, section: 'fire' })).rejects.toMatchObject({ status: 422 });
    await expect(createContact({ ...VALID, school_id: 99 })).rejects.toMatchObject({ status: 422 });
    await expect(createContact({ ...VALID, sort_order: -1 })).rejects.toMatchObject({ status: 422 });
  });

  it('allows the three digit lines and the usual separators', async () => {
    await expect(createContact({ ...VALID, phone: '911' })).resolves.toBeTruthy();
    await expect(createContact({ ...VALID, phone: '+1 (902) 555-0100' })).resolves.toBeTruthy();
  });

  it('keeps the verified date on a plain edit and stamps it on mark_verified', async () => {
    const before = (await listContacts()).find((r) => r.id === 1).last_verified_at;

    const plain = await updateContact(1, { ...VALID, section: 'emergency', mark_verified: false });
    expect(plain.last_verified_at).toBe(before);

    const verified = await updateContact(2, { ...VALID, section: 'mental_health', mark_verified: true });
    expect(verified.last_verified_at).toBeTruthy();
  });

  it('turns a number off and on, and refuses one that does not exist', async () => {
    expect((await setContactActive(1, false)).is_active).toBe(false);
    expect((await setContactActive(1, true)).is_active).toBe(true);
    await expect(setContactActive(999, false)).rejects.toMatchObject({ status: 404 });
    await expect(updateContact(999, VALID)).rejects.toMatchObject({ status: 404 });
  });
});
