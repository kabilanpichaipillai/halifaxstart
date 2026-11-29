import { describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { clearAddress, getAddress, saveAddress, suggestAddresses } from './mockAddressApi';

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

describe('mock address API (#15)', () => {
  it('has no address until one is saved', async () => {
    await signIn();

    expect(await getAddress()).toBeNull();
  });

  it('saves a trimmed address and shows it on return', async () => {
    await signIn();

    expect(await saveAddress('  5 Spring Garden Rd, Halifax, NS ')).toBe(
      '5 Spring Garden Rd, Halifax, NS',
    );
    expect(await getAddress()).toBe('5 Spring Garden Rd, Halifax, NS');
  });

  it('clears it', async () => {
    await signIn();
    await saveAddress('5 Spring Garden Rd, Halifax, NS');

    expect(await clearAddress()).toBeNull();
    expect(await getAddress()).toBeNull();
  });

  it.each(['ab', 'a'.repeat(256), '046 454 286 Barrington St'])(
    'refuses %j with 422, like the backend',
    async (address) => {
      await signIn();

      await expect(saveAddress(address)).rejects.toMatchObject({ status: 422 });
    },
  );

  it('suggests Halifax addresses that contain the query', async () => {
    await signIn();

    const found = await suggestAddresses('barr');

    expect(found.length).toBeGreaterThan(0);
    expect(found.every((label) => label.toLowerCase().includes('barr'))).toBe(true);
  });

  it('refuses a query under 3 characters', async () => {
    await signIn();

    await expect(suggestAddresses('ba')).rejects.toMatchObject({ status: 422 });
  });

  it('needs a signed-in student', async () => {
    await signIn();
    await logOut();

    await expect(getAddress()).rejects.toMatchObject({ status: 401 });
  });
});
