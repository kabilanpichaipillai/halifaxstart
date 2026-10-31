import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api';
import { renderApp } from '../test/renderApp';
import { MESSAGES } from '../validation/signup';
import { requestPasswordReset, SEEDED_EMAIL } from '../api/mockAuthApi';
import { RESET_SENT_MESSAGE } from './ForgotPasswordPage';

const NEW_PASSWORD = 'newpass99';

function lastResetToken() {
  const lines = console.info.mock.calls.map(([line]) => line).filter((l) => l.includes('reset'));
  return lines.at(-1).match(/token=([0-9a-f]+)/)[1];
}

async function sendResetLink(user, email) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Send reset link' }));
}

async function setNewPassword(user, password, confirmPassword = password) {
  await user.type(await screen.findByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm new password'), confirmPassword);
}

describe('Forgot password page', () => {
  it('opens from the Sign in page', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));

    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeDisabled();
  });

  it('replaces the form with the same message whether or not the account exists', async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/forgot-password');
    await sendResetLink(user, SEEDED_EMAIL);
    const existing = (await screen.findByRole('status')).textContent;
    expect(screen.queryByLabelText('Email')).toBeNull();
    unmount();

    renderApp('/forgot-password');
    await sendResetLink(user, 'nobody@dal.ca');
    const unknown = (await screen.findByRole('status')).textContent;

    expect(existing).toBe(RESET_SENT_MESSAGE);
    expect(unknown).toBe(RESET_SENT_MESSAGE);
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
  });

  it('sends the trimmed, lowercased email', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'requestPasswordReset');
    renderApp('/forgot-password');

    await sendResetLink(user, `  ${SEEDED_EMAIL.toUpperCase()} `);

    expect(spy).toHaveBeenCalledWith(SEEDED_EMAIL);
  });

  it('asks for a valid email before sending', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'requestPasswordReset');
    renderApp('/forgot-password');

    await sendResetLink(user, 'not-an-email');

    expect(screen.getByText(MESSAGES.emailInvalid)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('keeps the form and shows a retry message when the server cannot be reached', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'requestPasswordReset').mockRejectedValueOnce(new TypeError('offline'));
    renderApp('/forgot-password');

    await sendResetLink(user, SEEDED_EMAIL);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });
});

describe('Set new password page', () => {
  it('saves the new password, signs the student in and opens the checklist', async () => {
    const user = userEvent.setup();
    await requestPasswordReset(SEEDED_EMAIL);
    renderApp(`/reset-password?token=${lastResetToken()}`);

    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
    await setNewPassword(user, NEW_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Save and sign in' }));

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
    await expect(authApi.getCurrentUser()).resolves.toMatchObject({ email: SEEDED_EMAIL });
  });

  it('uses the sign-up password rule and confirm check', async () => {
    const user = userEvent.setup();
    await requestPasswordReset(SEEDED_EMAIL);
    renderApp(`/reset-password?token=${lastResetToken()}`);

    await setNewPassword(user, 'abcdefgh', 'abcdefgx');
    await user.tab();

    expect(screen.getByText(MESSAGES.passwordRule)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.confirmMismatch)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save and sign in' })).toBeDisabled();
  });

  it('shows "This link no longer works" for a link that was already used', async () => {
    await requestPasswordReset(SEEDED_EMAIL);
    const token = lastResetToken();
    await authApi.resetPassword({ token, password: NEW_PASSWORD });
    await authApi.logOut();
    renderApp(`/reset-password?token=${token}`);

    expect(
      await screen.findByRole('heading', { name: 'This link no longer works' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).toBeNull();
    expect(screen.getByRole('link', { name: 'Forgot password' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('shows "This link no longer works" for a link older than 1 hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await requestPasswordReset(SEEDED_EMAIL);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    renderApp(`/reset-password?token=${lastResetToken()}`);

    expect(
      await screen.findByRole('heading', { name: 'This link no longer works' }),
    ).toBeInTheDocument();
  });

  it('shows "This link no longer works" without a token', async () => {
    renderApp('/reset-password');

    expect(
      await screen.findByRole('heading', { name: 'This link no longer works' }),
    ).toBeInTheDocument();
  });

  it('switches to "This link no longer works" if the link expires while the form is open', async () => {
    const user = userEvent.setup();
    await requestPasswordReset(SEEDED_EMAIL);
    vi.spyOn(authApi, 'resetPassword').mockRejectedValueOnce(
      Object.assign(new Error('expired'), { status: 400 }),
    );
    renderApp(`/reset-password?token=${lastResetToken()}`);

    await setNewPassword(user, NEW_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Save and sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'This link no longer works' }),
    ).toBeInTheDocument();
  });
});
