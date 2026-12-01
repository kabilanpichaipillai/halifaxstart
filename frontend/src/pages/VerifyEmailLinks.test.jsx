import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';

// #180: where Verify email's button goes for each kind of visitor, pinned before the page is split.
const EMAIL = 'link.student@dal.ca';

function lastVerificationLink() {
  const line = console.info.mock.calls.map(([text]) => text).at(-1);
  return line.match(/(\/verify-email\?token=[0-9a-f]+)/)[1];
}

const button = async (heading, name) => {
  await screen.findByRole('heading', { name: heading });
  return screen.getByRole('link', { name });
};

describe('Verify email continue link', () => {
  it('sends a visitor with no token, signed out, to Sign in', async () => {
    renderApp('/verify-email');
    expect(await button("This link doesn't work", 'Sign in')).toHaveAttribute('href', '/login');
  });

  it('sends a signed-out student whose link worked to Sign in', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    const link = lastVerificationLink();
    await logOut();
    renderApp(link);
    expect(await button('Email verified', 'Sign in')).toHaveAttribute('href', '/login');
  });

  it('sends a signed-in student who is still not activated for a new link', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp('/verify-email?token=0000');
    expect(await button("This link doesn't work", 'Get a new link')).toHaveAttribute('href', '/check-email');
  });

  it('sends an activated student with an old link to their checklist', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/verify-email?token=0000');
    expect(await button("This link doesn't work", 'Go to my checklist')).toHaveAttribute('href', '/checklist');
  });
});
