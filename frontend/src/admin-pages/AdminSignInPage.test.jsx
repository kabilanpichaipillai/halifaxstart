import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/index.js';
import { renderApp } from '../test/renderApp';
import { MESSAGES } from '../validation/signup';

// #158 admin sign-in. #179: pins the page before its form logic is shared with the student sign-in.
const ADMIN_EMAIL = 'admin@dal.ca';
const ADMIN_PASSWORD = 'Admin-demo-pass1!';

const signInButton = () => screen.getByRole('button', { name: 'Sign in' });

async function signInWith(user, { email, password }) {
  await user.clear(screen.getByLabelText('Email'));
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(signInButton());
}

describe('Admin sign in page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows Email, Password and Sign in, with no Remember me or Google', () => {
    renderApp('/admin/login');

    expect(screen.getByRole('heading', { name: 'Admin sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.queryByLabelText('Remember me')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    expect(signInButton()).toBeDisabled();
  });

  it('enables Sign in only once both email and password are filled', async () => {
    const user = userEvent.setup();
    renderApp('/admin/login');

    await user.type(screen.getByLabelText('Email'), ADMIN_EMAIL);
    expect(signInButton()).toBeDisabled();
    await user.type(screen.getByLabelText('Password'), 'x');
    expect(signInButton()).toBeEnabled();
  });

  it('sends the trimmed, lowercased email without Remember me and opens the console', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(authApi, 'adminLogIn');
    renderApp('/admin/login');

    await signInWith(user, { email: `  ${ADMIN_EMAIL.toUpperCase()} `, password: ADMIN_PASSWORD });

    expect(spy).toHaveBeenCalledWith({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD, rememberMe: false });
    expect(await screen.findByRole('heading', { name: /Schools/ })).toBeInTheDocument();
  });

  it('shows the generic message for a wrong password and clears the password', async () => {
    const user = userEvent.setup();
    renderApp('/admin/login');

    await signInWith(user, { email: ADMIN_EMAIL, password: 'wrong1234' });

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.invalidCredentials);
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('hides the error once the email is edited', async () => {
    const user = userEvent.setup();
    renderApp('/admin/login');
    await signInWith(user, { email: ADMIN_EMAIL, password: 'wrong1234' });
    await screen.findByRole('alert');

    await user.type(screen.getByLabelText('Email'), 'x');

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a retry message when the server cannot be reached', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'adminLogIn').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp('/admin/login');

    await signInWith(user, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });

  it('locks Sign in for that email until Retry-After ends, but not for another email', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(authApi, 'adminLogIn').mockRejectedValueOnce(
      Object.assign(new Error('Too many attempts'), { status: 429, retryAfter: 60 }),
    );
    renderApp('/admin/login');

    await signInWith(user, { email: ADMIN_EMAIL, password: 'wrong1234' });
    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.tooManyAttempts);
    await user.type(screen.getByLabelText('Password'), ADMIN_PASSWORD);
    expect(signInButton()).toBeDisabled();

    await user.type(screen.getByLabelText('Email'), 'x');
    expect(signInButton()).toBeEnabled();
    await user.type(screen.getByLabelText('Email'), '{Backspace}');
    expect(signInButton()).toBeDisabled();

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(signInButton()).toBeEnabled();
  });
});
