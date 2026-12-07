import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';

const EMAIL = 'new.student@dal.ca';

function lastVerificationLink() {
  const line = console.info.mock.calls.map(([text]) => text).at(-1);
  return line.match(/(\/verify-email\?token=[0-9a-f]+)/)[1];
}

describe('Account activation', () => {
  it.each(['/checklist', '/onboarding', '/profile', '/ask', '/tasks/sin'])(
    'keeps a student who has not opened the activation link off %s',
    async (path) => {
      await signUp({ email: EMAIL, password: 'abcd1234' });
      renderApp(path);

      expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    },
  );

  it('sends an unactivated student to Check your email after log in', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    await logOut();
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), EMAIL);
    await user.type(screen.getByLabelText('Password'), 'abcd1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
  });

  it('still lets an unactivated student open the Emergency page', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp('/emergency');

    expect(await screen.findByRole('region', { name: 'Verify your email' })).toBeInTheDocument();
  });
});

describe('Verify your email banner', () => {
  it('shows on the Emergency page until the email is verified, with Resend', async () => {
    const user = userEvent.setup();
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp('/emergency');

    const banner = await screen.findByRole('region', { name: 'Verify your email' });
    await user.click(within(banner).getByRole('button', { name: 'Resend email' }));

    expect(await within(banner).findByText('We sent another verification email.')).toBeVisible();
    expect(within(banner).getByRole('button', { name: /Resend email \(\d+s\)/ })).toBeDisabled();
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`re-sent to ${EMAIL}`));
  });

  it('disappears once the verification link is opened', async () => {
    const user = userEvent.setup();
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp(lastVerificationLink());

    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Set up my checklist' }));

    expect(
      await screen.findByRole('heading', { name: 'Which school are you starting at?' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Verify your email' })).toBeNull();
  });

  it('shows "Email verified" in the signed-out web layout, with the HfxStart top bar (#165)', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp(lastVerificationLink());

    const heading = await screen.findByRole('heading', { name: 'Email verified' });
    // Same shell as Sign in and Check your email: the logo bar, then one centred card.
    expect(within(screen.getByRole('banner')).getByRole('img', { name: 'HfxStart' })).toBeVisible();
    expect(screen.getByRole('main')).toContainElement(heading);
    expect(screen.getByRole('main')).toHaveClass('guest__content');
  });

  it('explains when a link was already used', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    const link = lastVerificationLink();
    renderApp(link);
    await screen.findByRole('heading', { name: 'Email verified' });
    cleanup();

    renderApp(link);

    expect(await screen.findByRole('heading', { name: "This link doesn't work" })).toBeVisible();
  });

  it('is not shown to a verified student', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/checklist');

    await screen.findByRole('heading', { name: 'My checklist' });
    expect(screen.queryByRole('region', { name: 'Verify your email' })).toBeNull();
  });
});

describe('Profile menu (#14)', () => {
  it('has no Account placeholder: /account opens the checklist like any unknown page', async () => {
    // No story covers account settings (deletion and data export are Q19, a later edition).
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/account');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My checklist' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).toBeNull();
  });
});

describe('Log out', () => {
  it('sits in the Profile menu and the next visit asks for login', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: true });
    renderApp('/checklist');

    await user.click(await screen.findByRole('link', { name: 'Profile' }));
    const menu = screen.getByRole('list', { name: 'Profile menu' });
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Edit my answers',
      'Notifications',
      'Emergency contacts',
    ]);
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    cleanup();
    renderApp('/checklist');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('lands on the checklist (not Profile) when logging back in', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/profile');

    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    await user.type(await screen.findByLabelText('Email'), SEEDED_EMAIL);
    await user.type(screen.getByLabelText('Password'), SEEDED_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'My checklist' })).toBeInTheDocument();
  });
});
