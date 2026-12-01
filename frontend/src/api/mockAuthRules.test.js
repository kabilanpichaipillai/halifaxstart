import { beforeEach, describe, expect, it } from 'vitest';
import { createInvite, resetMockOrganisations } from '../admin-api/mockOrganisationsAdminApi';
import {
  adminLogIn,
  finishGoogleSignIn,
  logIn,
  logOut,
  SEEDED_EMAIL,
  SEEDED_PASSWORD,
  signUp,
  updateProfile,
} from './mockAuthApi';

/*
 * #180: what the mock auth API answers for sign-up, log in, Google and the display name, pinned
 * before signUp, logIn, finishGoogleSignIn, updateProfile and toUser are split up.
 */
const outcome = (promise) =>
  promise.then(
    (value) => value,
    (error) => `${error.status} ${error.message} ${error.retryAfter ?? 0}`,
  );

async function inviteToken(email) {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
  const { invite_url: url } = await createInvite(1, email);
  await logOut();
  return new URL(url).searchParams.get('invite');
}

beforeEach(() => resetMockOrganisations());

describe('mock sign-up', () => {
  it.each([
    ['a bad email', { email: 'nope', password: 'Password1' }, '422 Invalid email or password 0'],
    ['a weak password', { email: 'a@dal.ca', password: 'short' }, '422 Invalid email or password 0'],
    ['an email in use', { email: SEEDED_EMAIL, password: 'Password1' }, '409 Request failed 0'],
    ['an unknown invite', { email: 'a@dal.ca', password: 'Password1', invite: 'nope' }, '400 This invitation is invalid or has expired 0'],
  ])('refuses %s', async (_, input, expected) => {
    expect(await outcome(signUp(input))).toBe(expected);
  });

  it('refuses an invite for another email', async () => {
    const invite = await inviteToken('invited@dal.ca');

    expect(await outcome(signUp({ email: 'someone.else@dal.ca', password: 'Password1', invite }))).toBe(
      '400 This invitation is invalid or has expired 0',
    );
  });

  it('signs up unverified, without and with an invite', async () => {
    expect(await signUp({ email: 'NEW@dal.ca ', password: 'Password1' })).toEqual({
      email: 'new@dal.ca',
      is_verified: false,
    });
    const invite = await inviteToken('invited@dal.ca');
    expect(await signUp({ email: 'invited@dal.ca', password: 'Password1', invite })).toEqual({
      email: 'invited@dal.ca',
      is_verified: false,
      organisation_name: 'Dalhousie International Centre',
    });
  });
});

describe('mock log in', () => {
  it('signs in a student and an admin with the fields the backend sends', async () => {
    expect(await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD })).toEqual({
      email: SEEDED_EMAIL,
      is_verified: true,
    });
    expect(await logIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!' })).toEqual({
      email: 'admin@dal.ca',
      is_verified: true,
      is_admin: true,
    });
  });

  it('gives the same answer for an unknown email and a wrong password', async () => {
    expect(await outcome(logIn({ email: 'nobody@dal.ca', password: 'x' }))).toBe('401 Invalid email or password 0');
    expect(await outcome(logIn({ email: SEEDED_EMAIL, password: 'wrong' }))).toBe('401 Invalid email or password 0');
  });

  it('locks the email on the 10th failure, and refuses even the right password while locked', async () => {
    for (let i = 0; i < 9; i += 1) await outcome(logIn({ email: SEEDED_EMAIL, password: 'wrong' }));

    expect(await outcome(logIn({ email: SEEDED_EMAIL, password: 'wrong' }))).toBe('429 Too many attempts 900');
    expect(await outcome(logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD }))).toMatch(/^429 Too many attempts \d+$/);
  });
});

describe('mock Google sign-in', () => {
  it('refuses an email without @', async () => {
    expect(await outcome(finishGoogleSignIn({ email: 'nope' }))).toBe('400 Invalid Google account 0');
  });

  it('creates a new unverified account, then knows it on return', async () => {
    expect(await finishGoogleSignIn({ email: ' New.Person@Gmail.com ' })).toEqual({
      email: 'new.person@gmail.com',
      is_verified: false,
      is_new: true,
    });
    expect((await finishGoogleSignIn({ email: 'new.person@gmail.com' })).is_new).toBe(false);
  });

  it('links a verified email account without making it new', async () => {
    expect(await finishGoogleSignIn({ email: SEEDED_EMAIL })).toEqual({
      email: SEEDED_EMAIL,
      is_verified: true,
      is_new: false,
    });
  });

  it('takes over an unverified email account, which loses its password', async () => {
    await signUp({ email: 'pending@dal.ca', password: 'Password1' });

    expect(await finishGoogleSignIn({ email: 'pending@dal.ca' })).toEqual({
      email: 'pending@dal.ca',
      is_verified: false,
      is_new: false,
    });
    expect(await outcome(logIn({ email: 'pending@dal.ca', password: 'Password1' }))).toBe(
      '401 Invalid email or password 0',
    );
  });
});

describe('mock display name', () => {
  it('refuses when signed out or unverified', async () => {
    await logOut();
    expect(await outcome(updateProfile({ displayName: 'Ana' }))).toBe('401 Not signed in 0');
    await signUp({ email: 'pending@dal.ca', password: 'Password1' });
    expect(await outcome(updateProfile({ displayName: 'Ana' }))).toBe('403 Verify your email to continue 0');
  });

  it('saves a trimmed name, refuses one over 100 characters and clears a blank one', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await updateProfile({ displayName: '  Ana  ' })).toEqual({
      email: SEEDED_EMAIL,
      is_verified: true,
      display_name: 'Ana',
    });
    expect(await outcome(updateProfile({ displayName: 'x'.repeat(101) }))).toBe(
      '422 Display name must be at most 100 characters. 0',
    );
    expect(await updateProfile({ displayName: '   ' })).toEqual({ email: SEEDED_EMAIL, is_verified: true });
  });
});
