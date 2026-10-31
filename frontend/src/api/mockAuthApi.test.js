import { describe, expect, it, vi } from 'vitest';
import {
  checkResetToken,
  getCurrentUser,
  logIn,
  logOut,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  SEEDED_EMAIL,
  SEEDED_PASSWORD,
  signUp,
  updateProfile,
  verifyEmail,
} from './mockAuthApi';

const PASSWORD = 'abcd1234';

function lastVerificationToken() {
  const calls = console.info.mock.calls.map(([line]) => line);
  return calls.at(-1).match(/token=([0-9a-f]+)/)[1];
}

describe('mock auth API', () => {
  it('stores the email in lowercase and only a hash of the password', async () => {
    const result = await signUp({ email: 'New.Student@Dal.ca', password: PASSWORD });

    expect(result).toEqual({ email: 'new.student@dal.ca', is_verified: false });
    const stored = JSON.stringify({ ...localStorage, ...sessionStorage });
    expect(stored).toContain('new.student@dal.ca');
    expect(stored).toContain('passwordHash');
    expect(stored).not.toContain(PASSWORD);
  });

  it('rejects an already-registered email regardless of capitalisation with 409', async () => {
    await signUp({ email: 'student@dal.ca', password: PASSWORD });

    await expect(signUp({ email: 'STUDENT@dal.ca', password: PASSWORD })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('signs the student in after sign-up', async () => {
    await signUp({ email: 'student@dal.ca', password: PASSWORD });

    await expect(getCurrentUser()).resolves.toEqual({
      email: 'student@dal.ca',
      is_verified: false,
    });
  });

  it('logs in with the right password, any capitalisation of the email', async () => {
    await expect(
      logIn({ email: SEEDED_EMAIL.toUpperCase(), password: SEEDED_PASSWORD, rememberMe: false }),
    ).resolves.toEqual({ email: SEEDED_EMAIL, is_verified: true });
  });

  it('answers a wrong password and an unknown email the same way', async () => {
    // Await each call before starting the next: a second promise created up front rejects
    // before a handler is attached and Vitest reports it as an unhandled rejection.
    await expect(
      logIn({ email: SEEDED_EMAIL, password: 'wrong1234', rememberMe: false }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });
    await expect(
      logIn({ email: 'nobody@dal.ca', password: SEEDED_PASSWORD }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });
  });

  it('locks the email for 15 minutes after 10 failed logins in 15 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const attempt = (password) => logIn({ email: SEEDED_EMAIL, password, rememberMe: false });

    for (let i = 0; i < 9; i += 1) {
      await expect(attempt('wrong1234')).rejects.toMatchObject({ status: 401 });
    }
    await expect(attempt('wrong1234')).rejects.toMatchObject({ status: 429, retryAfter: 900 });
    // Even the right password is refused during the lockout.
    await expect(attempt(SEEDED_PASSWORD)).rejects.toMatchObject({ status: 429 });

    vi.advanceTimersByTime(15 * 60 * 1000);
    await expect(attempt(SEEDED_PASSWORD)).resolves.toMatchObject({ email: SEEDED_EMAIL });
  });

  it('forgets failures older than 15 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const attempt = () => logIn({ email: SEEDED_EMAIL, password: 'wrong1234', rememberMe: false });

    for (let i = 0; i < 9; i += 1) await attempt().catch(() => {});
    vi.advanceTimersByTime(16 * 60 * 1000);

    await expect(attempt()).rejects.toMatchObject({ status: 401 });
  });

  it('keeps a "Remember me" session for 30 days, otherwise only for the browser session', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    // Closing the browser clears sessionStorage but not localStorage.
    sessionStorage.clear();
    vi.advanceTimersByTime(29 * 24 * 60 * 60 * 1000);
    await expect(getCurrentUser()).resolves.toMatchObject({ email: SEEDED_EMAIL });

    vi.advanceTimersByTime(2 * 24 * 60 * 60 * 1000);
    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });

    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await expect(getCurrentUser()).resolves.toMatchObject({ email: SEEDED_EMAIL });
    sessionStorage.clear();
    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });
  });

  it('ends the session on log out', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    await logOut();

    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });
  });

  it('verifies the email once with a link that expires after 24 hours', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await signUp({ email: 'student@dal.ca', password: PASSWORD });
    const token = lastVerificationToken();

    await expect(verifyEmail(token)).resolves.toEqual({
      email: 'student@dal.ca',
      is_verified: true,
    });
    await expect(verifyEmail(token)).rejects.toMatchObject({ status: 400 });

    await signUp({ email: 'late@dal.ca', password: PASSWORD });
    const lateToken = lastVerificationToken();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    await expect(verifyEmail(lateToken)).rejects.toMatchObject({ status: 400 });
  });

  it('answers a reset request the same way for unknown emails and sends no link', async () => {
    await expect(requestPasswordReset('nobody@dal.ca')).resolves.toBeNull();
    expect(console.info).not.toHaveBeenCalled();

    await expect(requestPasswordReset(SEEDED_EMAIL.toUpperCase())).resolves.toBeNull();
    expect(console.info).toHaveBeenCalledTimes(1);
  });

  it('resets the password once with a link that expires after 1 hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await requestPasswordReset(SEEDED_EMAIL);
    const token = lastVerificationToken();

    await expect(checkResetToken(token)).resolves.toBeNull();
    await expect(resetPassword({ token, password: 'short' })).rejects.toMatchObject({
      status: 422,
    });
    await expect(resetPassword({ token, password: 'newpass99' })).resolves.toEqual({
      email: SEEDED_EMAIL,
      is_verified: true,
    });
    await expect(getCurrentUser()).resolves.toMatchObject({ email: SEEDED_EMAIL });
    await expect(checkResetToken(token)).rejects.toMatchObject({ status: 400 });
    await expect(resetPassword({ token, password: 'other1234' })).rejects.toMatchObject({
      status: 400,
    });

    await expect(
      logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      logIn({ email: SEEDED_EMAIL, password: 'newpass99', rememberMe: false }),
    ).resolves.toMatchObject({ email: SEEDED_EMAIL });

    await requestPasswordReset(SEEDED_EMAIL);
    const lateToken = lastVerificationToken();
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    await expect(checkResetToken(lateToken)).rejects.toMatchObject({ status: 400 });
  });

  it('replaces an earlier reset link with the newest one', async () => {
    await requestPasswordReset(SEEDED_EMAIL);
    const first = lastVerificationToken();
    await requestPasswordReset(SEEDED_EMAIL);

    await expect(checkResetToken(first)).rejects.toMatchObject({ status: 400 });
    await expect(checkResetToken(lastVerificationToken())).resolves.toBeNull();
  });

  it('refuses a resend within 60 seconds of the previous one', async () => {
    vi.useFakeTimers();
    await resendVerification('student@dal.ca');

    vi.advanceTimersByTime(20_000);
    await expect(resendVerification('student@dal.ca')).rejects.toMatchObject({
      status: 429,
      retryAfter: 40,
    });

    vi.advanceTimersByTime(40_000);
    await expect(resendVerification('student@dal.ca')).resolves.toBeNull();
  });
});

describe('mock auth API: display name (#14, #155)', () => {
  async function logInSeeded() {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  }

  it('saves the trimmed display name and returns it with the user', async () => {
    await logInSeeded();

    const expected = { email: SEEDED_EMAIL, is_verified: true, display_name: 'Amara' };
    await expect(updateProfile({ displayName: '  Amara  ' })).resolves.toEqual(expected);
    await expect(getCurrentUser()).resolves.toEqual(expected);
  });

  it('clears the display name when it is blank', async () => {
    await logInSeeded();
    await updateProfile({ displayName: 'Amara' });

    await expect(updateProfile({ displayName: '   ' })).resolves.toEqual({
      email: SEEDED_EMAIL,
      is_verified: true,
    });
  });

  it('refuses a display name over 100 characters with 422', async () => {
    await logInSeeded();

    await expect(updateProfile({ displayName: 'x'.repeat(101) })).rejects.toMatchObject({
      status: 422,
    });
  });

  it('needs someone signed in', async () => {
    await expect(updateProfile({ displayName: 'Amara' })).rejects.toMatchObject({ status: 401 });
  });
});
