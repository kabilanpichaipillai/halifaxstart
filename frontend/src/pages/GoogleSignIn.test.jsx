import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api';
import {
  finishGoogleSignIn,
  getCurrentUser,
  logIn,
  logOut,
  MOCK_GOOGLE_ACCOUNTS,
  MOCK_GOOGLE_EMAIL,
  signUp,
  verifyEmail,
} from '../api/mockAuthApi';
import { GOOGLE_ERROR_MESSAGES } from '../components/GoogleButton';
import { renderApp } from '../test/renderApp';

const googleButton = () => screen.getByRole('button', { name: 'Continue with Google' });
const chooserHeading = () => screen.findByRole('heading', { name: 'Choose an account' });
const accountButton = (email) => screen.getByRole('button', { name: new RegExp(email) });
const onboardingHeading = () =>
  screen.findByRole('heading', { name: 'Which school are you starting at?' });
const checklistHeading = () => screen.findByRole('heading', { level: 1, name: 'My checklist' });
const checkEmailHeading = () => screen.findByRole('heading', { name: 'Check your email' });

function lastVerificationToken() {
  const line = console.info.mock.calls.map(([text]) => text).at(-1);
  return line.match(/\/verify-email\?token=([0-9a-f]+)/)[1];
}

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

  it('opens the account chooser without signing anyone in (AC2)', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(googleButton());

    expect(await chooserHeading()).toBeInTheDocument();
    for (const account of MOCK_GOOGLE_ACCOUNTS) {
      expect(accountButton(account.email)).toBeInTheDocument();
    }
    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });
  });

  it.each(['login', 'signup'])(
    'emails an activation link and waits on Check your email for a new account from /%s',
    async (origin) => {
      const user = userEvent.setup();
      const spy = vi.spyOn(authApi, 'continueWithGoogle');
      renderApp(`/${origin}`);

      await user.click(googleButton());
      await chooserHeading();
      await user.click(accountButton(MOCK_GOOGLE_EMAIL));

      expect(await checkEmailHeading()).toBeInTheDocument();
      expect(screen.getByText(MOCK_GOOGLE_EMAIL)).toBeInTheDocument();
      expect(spy).toHaveBeenCalledWith({ origin, rememberMe: false });
      expect(console.info).toHaveBeenCalledWith(
        expect.stringContaining(`sent to ${MOCK_GOOGLE_EMAIL}`),
      );
      await expect(getCurrentUser()).resolves.toEqual({
        email: MOCK_GOOGLE_EMAIL,
        is_verified: false,
      });
    },
  );

  it('starts onboarding once the new Google account is activated (AC3, AC4)', async () => {
    const user = userEvent.setup();
    renderApp('/signup');
    await user.click(googleButton());
    await chooserHeading();
    await user.click(accountButton(MOCK_GOOGLE_EMAIL));
    await checkEmailHeading();

    await verifyEmail(lastVerificationToken());
    await user.click(screen.getByRole('button', { name: "I've confirmed my email" }));

    expect(await onboardingHeading()).toBeInTheDocument();
  });

  it('keeps a returning Google account that was never activated on Check your email', async () => {
    await finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL });
    await logOut();
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(googleButton());
    await chooserHeading();
    await user.click(accountButton(MOCK_GOOGLE_EMAIL));

    expect(await checkEmailHeading()).toBeInTheDocument();
  });

  it('opens the checklist for a returning Google account and keeps Remember me (AC5)', async () => {
    await finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL });
    await verifyEmail(lastVerificationToken());
    await logOut();
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'continueWithGoogle');
    renderApp('/login');

    await user.click(screen.getByLabelText('Remember me'));
    await user.click(googleButton());
    await chooserHeading();
    await user.click(accountButton(MOCK_GOOGLE_EMAIL));

    expect(await checklistHeading()).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith({ origin: 'login', rememberMe: true });
    expect(localStorage.getItem('hfx.mock.session')).toContain(MOCK_GOOGLE_EMAIL);
  });

  it('signs in with another Google account typed on the chooser', async () => {
    const user = userEvent.setup();
    renderApp('/signup');

    await user.click(googleButton());
    await chooserHeading();
    await user.click(screen.getByRole('button', { name: 'Use another account' }));
    await user.type(screen.getByLabelText('Google account email'), 'New.Person@Gmail.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await checkEmailHeading()).toBeInTheDocument();
    await expect(getCurrentUser()).resolves.toMatchObject({ email: 'new.person@gmail.com' });
  });

  it('returns to Sign in with no error and no session when cancelled (AC6)', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(googleButton());
    await chooserHeading();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(googleButton()).toBeEnabled();
    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });
  });

  it('shows no error when the backend reports a cancelled sign-in (AC6)', () => {
    renderApp('/login?google_error=cancelled');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a friendly error after a failure and lets the student retry (AC7)', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(googleButton());
    await chooserHeading();
    await user.click(screen.getByRole('button', { name: 'Simulate a Google error' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(GOOGLE_ERROR_MESSAGES.failed);
    await user.click(googleButton());
    await chooserHeading();
    await user.click(accountButton(MOCK_GOOGLE_EMAIL));
    expect(await checkEmailHeading()).toBeInTheDocument();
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

  it('shows an error and re-enables the button when Google cannot be reached', async () => {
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
    await finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL });
    await expect(logIn({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' })).rejects.toMatchObject({
      status: 401,
    });
  });

  it('signs a returning account in again without creating a new one', async () => {
    await expect(finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL })).resolves.toMatchObject({
      is_new: true,
    });
    await expect(finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL })).resolves.toMatchObject({
      is_new: false,
    });
  });

  it('links an unverified account with the same email, drops its password, sends a new link', async () => {
    await signUp({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' });
    const signUpToken = lastVerificationToken();

    await expect(finishGoogleSignIn({ email: MOCK_GOOGLE_EMAIL })).resolves.toEqual({
      email: MOCK_GOOGLE_EMAIL,
      is_verified: false,
      is_new: false,
    });
    expect(lastVerificationToken()).not.toBe(signUpToken);
    await expect(verifyEmail(signUpToken)).rejects.toMatchObject({ status: 400 });
    await expect(logIn({ email: MOCK_GOOGLE_EMAIL, password: 'abcd1234' })).rejects.toMatchObject({
      status: 401,
    });
  });
});
