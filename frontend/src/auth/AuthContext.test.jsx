import { act, render, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { authApi } from '../api';
import { SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

describe('AuthProvider', () => {
  // #180: screens list these in effect dependencies, so they must not change between renders.
  it('keeps the same session actions while the signed-in user changes', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = result.current;

    await act(() => result.current.logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }));

    expect(result.current.user?.email).toBe(SEEDED_EMAIL);
    for (const name of ['signUp', 'logIn', 'adminLogIn', 'logOut', 'refreshUser', 'verifyEmail', 'resetPassword']) {
      expect(result.current[name]).toBe(before[name]);
    }
  });

  it('starts loading, then has no user when nobody is signed in', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('restores an existing session on load', async () => {
    await signUp({ email: 'new@dal.ca', password: 'abcd1234' });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() =>
      expect(result.current.user).toEqual({ email: 'new@dal.ca', isVerified: false }),
    );
  });

  it('logs in and out', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() =>
      result.current.logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }),
    );
    expect(result.current.user).toEqual({ email: SEEDED_EMAIL, isVerified: true });
    expect(result.current.loggedOut).toBe(false);

    await act(() => result.current.logOut());
    expect(result.current.user).toBeNull();
    expect(result.current.loggedOut).toBe(true);
  });

  it('keeps a log in made while the first session check is still running', async () => {
    let finishCheck;
    vi.spyOn(authApi, 'getCurrentUser').mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        finishCheck = reject;
      }),
    );
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(() =>
      result.current.logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }),
    );
    await act(async () => finishCheck(new Error('401 from before the log in')));

    expect(result.current.user).toEqual({ email: SEEDED_EMAIL, isVerified: true });
  });

  it('saves the display name and keeps it on the signed-in user (#155)', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(() =>
      result.current.logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }),
    );

    await act(() => result.current.updateDisplayName('Amara'));

    expect(result.current.user).toEqual({
      email: SEEDED_EMAIL,
      isVerified: true,
      displayName: 'Amara',
    });
  });

  it('does not change the user when log in fails', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() =>
      expect(
        result.current.logIn({ email: SEEDED_EMAIL, password: 'wrong1234', rememberMe: false }),
      ).rejects.toMatchObject({ status: 401 }),
    );
    expect(result.current.user).toBeNull();
  });

  it('throws a clear error when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Orphan() {
      useAuth();
      return null;
    }

    expect(() => render(<Orphan />)).toThrow('useAuth must be used inside <AuthProvider>');
  });
});
