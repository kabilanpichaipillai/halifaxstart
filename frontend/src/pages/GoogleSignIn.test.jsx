import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api';
import {
  continueWithGoogle,
  getCurrentUser,
  logIn,
  logOut,
  MOCK_GOOGLE_EMAIL,
  signUp,
} from '../api/mockAuthApi';
import { GOOGLE_ERROR_MESSAGES } from '../components/GoogleButton';
import { renderApp } from '../test/renderApp';

const googleButton = () => screen.getByRole('button', { name: 'Continue with Google' });

describe('Continue with Google (#10)', () => {
  it('puts Google above the form on Sign up and below Sign in on Sign in', () => {
    const { unmount } = renderApp('/signup');
    expect(googleButton().compareDocumentPosition(screen.getByLabelText('Email'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    unmount();

    renderApp('/login');
    expect(
      googleButton().compareDocumentPosition(screen.getByRole('button', { name: 'Sign in' })),
    ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
  });

  it('starts onboarding after a new Google account signs up', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'continueWithGoogle');
    renderApp('/signup');

    await user.click(googleButton());

    expect(
      await screen.findByRole('heading', { name: 'Which school are you starting at?' }),
    ).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith({ origin: 'signup', rememberMe: false });
    await expect(getCurrentUser()).resolves.toEqual({ email: MOCK_GOOGLE_EMAIL, is_verified: true });
  });

  it('opens the checklist for a returning Google account and passes Remember me', async () => {
    await continueWithGoogle();
    await logOut();
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'continueWithGoogle');
    renderApp('/login');

    await user.click(screen.getByLabelText('Remember me'));
    await user.click(googleButton());

    expect(await screen.findByRole('heading', { level: 1, name: 'My checklist' })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith({ origin: 'login', rememberMe: true });
  });

  it.each(Object.entries(GOOGLE_ERROR_MESSAGES))(
    'shows the ?google_error=%s message from the backend',
    async (code, message) => {
      renderApp(`/login?google_error=${code}`);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    },
  );

  it('shows the generic message for an unknown error code on Sign up', async () => {
    renderApp('/signup?google_error=something_new');
    expect(await screen.findByRole('alert')).toHaveTextContent(GOOGLE_ERROR_MESSAGES.failed);
  });

  it('shows an error and re-enables the button when Google fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'continueWithGoogle').mockRejectedValue(new Error('network'));
    renderApp('/signup');

    await user.click(googleButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(GOOGLE_ERROR_MESSAGES.failed);
    expect(googleButton()).toBeEnabled();
  });
});

describe('mock Google account', () => {
  it('has no password, so email log in is refused', async () => {
    await continueWithGoogle();
    await expect(logIn({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' })).rejects.toMatchObject({
      status: 401,
    });
  });

  it('links an unverified account with the same email and drops its password', async () => {
    await signUp({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' });

    await expect(continueWithGoogle()).resolves.toEqual({
      email: MOCK_GOOGLE_EMAIL,
      is_verified: true,
      is_new: false,
    });
    await expect(logIn({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' })).rejects.toMatchObject({
      status: 401,
    });
  });
});
