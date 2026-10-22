import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import { MESSAGES } from '../validation/signup';
import { SEEDED_EMAIL } from '../api/mockAuthApi';

async function fillForm(user, { email, password, confirmPassword = password }) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmPassword);
  await user.tab();
}

const createAccountButton = () => screen.getByRole('button', { name: 'Create account' });

describe('Sign up page', () => {
  it('shows the subtitle, Google, the three fields, Create account and Sign in', () => {
    renderApp('/signup');

    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    expect(screen.getByText('For students starting out in Halifax.')).toBeInTheDocument();
    expect(
      screen.getByText('At least 8 characters, with a letter and a number.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('type', 'password');
    expect(createAccountButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByText(/Already have an account\?/)).toBeInTheDocument();
  });

  it('creates the account and lands on "Check your email" with the lowercased email', async () => {
    const user = userEvent.setup();
    renderApp('/signup');

    await fillForm(user, { email: 'New.Student@Dal.ca', password: 'abcd1234' });
    await user.click(createAccountButton());

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText('new.student@dal.ca')).toBeInTheDocument();
    expect(console.info).toHaveBeenCalledWith(
      expect.stringContaining('Verification email sent to new.student@dal.ca'),
    );
  });

  it.each([
    ['under 8 characters', 'abc123'],
    ['without a number', 'abcdefgh'],
    ['without a letter', '12345678'],
  ])('refuses a password %s with a clear message', async (_case, password) => {
    const user = userEvent.setup();
    renderApp('/signup');

    await fillForm(user, { email: 'student@dal.ca', password });

    expect(screen.getByText(MESSAGES.passwordRule)).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    expect(createAccountButton()).toBeDisabled();
  });

  it('refuses a confirmation that does not match', async () => {
    const user = userEvent.setup();
    renderApp('/signup');

    await fillForm(user, {
      email: 'student@dal.ca',
      password: 'abcd1234',
      confirmPassword: 'abcd12345',
    });

    expect(screen.getByText(MESSAGES.confirmMismatch)).toBeInTheDocument();
    expect(createAccountButton()).toBeDisabled();
  });

  it('shows "That email can\'t be used." under Email for an existing email', async () => {
    const user = userEvent.setup();
    renderApp('/signup');

    await fillForm(user, { email: SEEDED_EMAIL.toUpperCase(), password: 'abcd1234' });
    await user.click(createAccountButton());

    expect(await screen.findByText(MESSAGES.emailUnavailable)).toHaveAttribute('id', 'email-error');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/taken|already (registered|exists)|has an account/i)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });
});
