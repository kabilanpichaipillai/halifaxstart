import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { authApi } from '../api';
import { renderApp } from '../test/renderApp';
import { MESSAGES } from '../validation/signup';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';

const logInButton = () => screen.getByRole('button', { name: 'Log in' });

async function logInWith(user, { email, password, rememberMe = false }) {
  await user.clear(screen.getByLabelText('Email'));
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  if (rememberMe) await user.click(screen.getByLabelText('Remember me'));
  await user.click(logInButton());
}

describe('Log in page', () => {
  it('shows Email, Password, Remember me and Log in', () => {
    renderApp('/login');

    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Remember me')).not.toBeChecked();
    expect(logInButton()).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeInTheDocument();
    expect(screen.getByText(/New here?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
  });

  it('enables Log in only once both email and password are filled', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), SEEDED_EMAIL);
    expect(logInButton()).toBeDisabled();
    await user.type(screen.getByLabelText('Password'), 'x');
    expect(logInButton()).toBeEnabled();
  });

  it('sends the trimmed, lowercased email and the Remember me choice', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'logIn');
    renderApp('/login');

    await logInWith(user, {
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

    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    await screen.findByRole('heading', { name: 'My checklist' });

    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(SEEDED_PASSWORD);
  });

  it('shows a retry message when the server cannot be reached', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'logIn').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp('/login');

    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
  });

  it('logs in and lands on the checklist', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
  });

  it('shows the same generic message for a wrong password and an unknown email', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await logInWith(user, { email: SEEDED_EMAIL, password: 'wrong1234' });
    const wrongPassword = (await screen.findByRole('alert')).textContent;

    await logInWith(user, { email: 'nobody@dal.ca', password: SEEDED_PASSWORD });
    const unknownEmail = (await screen.findByRole('alert')).textContent;

    expect(wrongPassword).toBe(MESSAGES.invalidCredentials);
    expect(unknownEmail).toBe(MESSAGES.invalidCredentials);
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('shows "Too many attempts" after 10 failed logins', async () => {
    const user = userEvent.setup();
    for (let i = 0; i < 9; i += 1) {
      await logIn({ email: SEEDED_EMAIL, password: 'wrong1234' }).catch(() => {});
    }
    renderApp('/login');

    await logInWith(user, { email: SEEDED_EMAIL, password: 'wrong1234' });
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.tooManyAttempts);

    // Even the right password is refused during the lockout, with the same message.
    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.tooManyAttempts);
  });

  it('with Remember me, is still logged in after the browser is closed and reopened', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    await screen.findByRole('heading', { name: 'My checklist' });

    cleanup();
    sessionStorage.clear(); // closing the browser ends session storage
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
  });

  it('without Remember me, asks to log in again after the browser is reopened', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });
    await screen.findByRole('heading', { name: 'My checklist' });

    cleanup();
    sessionStorage.clear();
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('sends a signed-out visitor to log in, then back to the screen they asked for', async () => {
    const user = userEvent.setup();
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    await logInWith(user, { email: SEEDED_EMAIL, password: SEEDED_PASSWORD });

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
  });
});
