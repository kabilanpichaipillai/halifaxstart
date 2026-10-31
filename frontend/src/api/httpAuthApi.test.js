import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkResetToken,
  continueWithGoogle,
  getCurrentUser,
  logIn,
  logOut,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signUp,
  updateProfile,
  verifyEmail,
} from './httpAuthApi';
import { ApiError } from './ApiError';

function respond(status, body, headers = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function mockFetch(response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sentRequest(fetchMock) {
  const [url, options] = fetchMock.mock.calls[0];
  return { url, ...options, body: options.body && JSON.parse(options.body) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP auth API (backend contract)', () => {
  it('logs in with remember_me and sends cookies', async () => {
    const fetchMock = mockFetch(respond(200, { email: 'a@dal.ca', is_verified: false }));

    await expect(
      logIn({ email: 'a@dal.ca', password: 'abcd1234', rememberMe: true }),
    ).resolves.toEqual({ email: 'a@dal.ca', is_verified: false });

    expect(sentRequest(fetchMock)).toMatchObject({
      url: '/api/v1/auth/login',
      method: 'POST',
      credentials: 'include',
      body: { email: 'a@dal.ca', password: 'abcd1234', remember_me: true },
    });
  });

  it('turns a 401 into an ApiError without exposing why the login failed', async () => {
    mockFetch(respond(401, { detail: 'Invalid email or password' }));

    const error = await logIn({ email: 'a@dal.ca', password: 'x', rememberMe: false }).catch(
      (e) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, message: 'Invalid email or password' });
  });

  it('reads Retry-After on a 429 lockout', async () => {
    mockFetch(respond(429, { detail: 'Too many attempts' }, { 'Retry-After': '900' }));

    await expect(
      logIn({ email: 'a@dal.ca', password: 'x', rememberMe: false }),
    ).rejects.toMatchObject({ status: 429, retryAfter: 900 });
  });

  it('asks who is signed in with a GET and no body', async () => {
    const fetchMock = mockFetch(respond(200, { email: 'a@dal.ca', is_verified: true }));

    await getCurrentUser();

    const request = sentRequest(fetchMock);
    expect(request).toMatchObject({ url: '/api/v1/auth/me', method: 'GET', credentials: 'include' });
    expect(request.body).toBeUndefined();
  });

  it('rejects with 401 when nobody is signed in', async () => {
    mockFetch(respond(401, { detail: 'Not authenticated' }));

    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });
  });

  it('logs out and accepts an empty 204 response', async () => {
    const fetchMock = mockFetch(new Response(null, { status: 204 }));

    await expect(logOut()).resolves.toBeNull();
    expect(sentRequest(fetchMock)).toMatchObject({ url: '/api/v1/auth/logout', method: 'POST' });
  });

  it('signs up, verifies and resends against the documented paths', async () => {
    const fetchMock = mockFetch(respond(201, { email: 'a@dal.ca', is_verified: false }));
    await signUp({ email: 'a@dal.ca', password: 'abcd1234', confirmPassword: 'abcd1234' });
    fetchMock.mockResolvedValue(respond(200, { email: 'a@dal.ca', is_verified: true }));
    await verifyEmail('token123');
    fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
    await resendVerification('a@dal.ca');

    const calls = fetchMock.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)]);
    expect(calls).toEqual([
      [
        '/api/v1/auth/signup',
        { email: 'a@dal.ca', password: 'abcd1234', confirmPassword: 'abcd1234' },
      ],
      ['/api/v1/auth/verify-email', { token: 'token123' }],
      ['/api/v1/auth/resend-verification', { email: 'a@dal.ca' }],
    ]);
  });

  it('requests, checks and uses a password reset link against the documented paths', async () => {
    const fetchMock = mockFetch(new Response(null, { status: 202 }));
    await requestPasswordReset('a@dal.ca');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await checkResetToken('token123');
    fetchMock.mockResolvedValueOnce(respond(200, { email: 'a@dal.ca', is_verified: true }));
    await expect(resetPassword({ token: 'token123', password: 'newpass99' })).resolves.toEqual({
      email: 'a@dal.ca',
      is_verified: true,
    });

    const calls = fetchMock.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)]);
    expect(calls).toEqual([
      ['/api/v1/auth/forgot-password', { email: 'a@dal.ca' }],
      ['/api/v1/auth/reset-password/check', { token: 'token123' }],
      ['/api/v1/auth/reset-password', { token: 'token123', password: 'newpass99' }],
    ]);
  });

  it('rejects with 400 when a reset link is used, expired or invalid', async () => {
    mockFetch(respond(400, { detail: 'This link no longer works' }));

    await expect(checkResetToken('old')).rejects.toMatchObject({ status: 400 });
  });
});

describe('HTTP auth API: Continue with Google (#10)', () => {
  it('navigates the page to the backend start route with origin and remember_me', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });

    const result = continueWithGoogle({ origin: 'login', rememberMe: true });

    expect(assign).toHaveBeenCalledWith('/api/v1/auth/google/start?origin=login&remember_me=true');
    expect(result).toBeInstanceOf(Promise);
  });

});

describe('HTTP auth API: display name (#14, #155)', () => {
  it('saves the display name with PATCH /auth/me', async () => {
    const saved = { email: 'a@dal.ca', is_verified: true, display_name: 'Amara' };
    const fetchMock = mockFetch(respond(200, saved));

    await expect(updateProfile({ displayName: 'Amara' })).resolves.toEqual(saved);

    expect(sentRequest(fetchMock)).toMatchObject({
      url: '/api/v1/auth/me',
      method: 'PATCH',
      credentials: 'include',
      body: { display_name: 'Amara' },
    });
  });
});
