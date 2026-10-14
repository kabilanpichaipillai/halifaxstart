import { describe, expect, it, vi } from 'vitest';
import { resendVerification, signUp } from './mockAuthApi';

describe('mock auth API', () => {
  it('stores the email in lowercase and never stores the password', async () => {
    const result = await signUp({ email: 'New.Student@Dal.ca', password: 'abcd1234' });

    expect(result).toEqual({ email: 'new.student@dal.ca' });
    const stored = JSON.stringify({ ...localStorage });
    expect(stored).toContain('new.student@dal.ca');
    expect(stored).not.toContain('abcd1234');
  });

  it('rejects an already-registered email regardless of capitalisation with 409', async () => {
    await signUp({ email: 'student@dal.ca', password: 'abcd1234' });

    await expect(signUp({ email: 'STUDENT@dal.ca', password: 'abcd1234' })).rejects.toMatchObject({
      status: 409,
    });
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
