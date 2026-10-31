import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api';
import { renderApp } from '../test/renderApp';
import { MESSAGES } from '../validation/signup';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';

const signInButton = () => screen.getByRole('button', { name: 'Sign in' });

async function signInWith(user, { email, password, rememberMe = false }) {
  await user.clear(screen.getByLabelText('Email'));
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  if (rememberMe) await user.click(screen.getByLabelText('Remember me'));
  await user.click(signInButton());
}

describe('Sign in page', () => {
  it('shows Email, Password, Remember me and Sign in', () => {
    renderApp('/login');

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Remember me')).not.toBeChecked();
    expect(signInButton()).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeInTheDocument();
    expect(screen.getByText(/New here?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
  });

  it('enables Sign in only once both email and password are filled', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), SEEDED_EMAIL);
    expect(signInButton()).toBeDisabled();
    await user.type(screen.getByLabelText('Password'), 'x');
    expect(signInButton()).toBeEnabled();
  });

  it('sends the trimmed, lowercased email and the Remember me choice', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'logIn');
    renderApp('/login');

    await signInWith(user, {
      email: `  ${SEEDED_EMAIL.toUpperCase()} `,
      password: SEEDED_PASSWORD,
      rememberMe: true,
    });

    expect(spy).toHaveBeenCalledWith({
      email: SEEDED_EMAIL,
      password: SEEDED_PASSWORD,
      rememberMe: true,
    });
  });

  it('never keeps the password in browser storage', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    await screen.findByRole('heading', { name: 'My checklist' });

    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(SEEDED_PASSWORD);
  });

  it('shows a retry message when the server cannot be reached', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'logIn').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
  });

  it('signs in and lands on the checklist', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
  });

  it('shows the same generic message for a wrong password and an unknown email', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: 'wrong1234' });
    const wrongPassword = (await screen.findByRole('alert')).textContent;

    await signInWith(user, { email: 'nobody@dal.ca', password: SEEDED_PASSWORD });
    const unknownEmail = (await screen.findByRole('alert')).textContent;

    expect(wrongPassword).toBe(MESSAGES.invalidCredentials);
    expect(unknownEmail).toBe(MESSAGES.invalidCredentials);
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('shows "Too many attempts" after 10 failed sign-ins', async () => {
    const user = userEvent.setup();
    for (let i = 0; i < 9; i += 1) {
      await logIn({ email: SEEDED_EMAIL, password: 'wrong1234' }).catch(() => {});
    }
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: 'wrong1234' });
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.tooManyAttempts);

    // Sign in stays disabled for the locked email, even with the right password typed in.
    await user.type(screen.getByLabelText('Password'), SEEDED_PASSWORD);
    expect(signInButton()).toBeDisabled();

    // Another email can still try.
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'nobody@dal.ca');
    expect(signInButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('enables Sign in again once the lockout ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(authApi, 'logIn').mockRejectedValueOnce(
      Object.assign(new Error('Too many attempts'), { status: 429, retryAfter: 60 }),
    );
    renderApp('/login');

    await signInWith(user, { email: SEEDED_EMAIL, password: 'wrong1234' });
    await screen.findByRole('alert');
    await user.type(screen.getByLabelText('Password'), SEEDED_PASSWORD);
    expect(signInButton()).toBeDisabled();

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(signInButton()).toBeEnabled();
    vi.useRealTimers();
  });

  it('with Remember me, is still logged in after the browser is closed and reopened', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    await screen.findByRole('heading', { name: 'My checklist' });

    cleanup();
    sessionStorage.clear(); // closing the browser ends session storage
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
  });

  it('without Remember me, asks to sign in again after the browser is reopened', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });
    await screen.findByRole('heading', { name: 'My checklist' });

    cleanup();
    sessionStorage.clear();
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('sends a signed-out visitor to sign in, then back to the screen they asked for', async () => {
    const user = userEvent.setup();
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    await signInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
  });
});
