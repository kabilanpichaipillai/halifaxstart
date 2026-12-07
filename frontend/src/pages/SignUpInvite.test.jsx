import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import * as mockAuthApi from '../api/mockAuthApi';
import { createInvite } from '../admin-api/mockOrganisationsAdminApi';

// #114: an organisation's invite link opens sign-up with the email filled in.
async function inviteFor(email) {
  const { invite_url: url } = await createInvite(1, email);
  return new URL(url).searchParams.get('invite');
}

describe('Sign up from an organisation invite', () => {
  it('says who invited the student, fills in the email and hides Google', async () => {
    const token = await inviteFor('new.member@dal.ca');
    renderApp(`/signup?invite=${token}`);

    expect(await screen.findByText(/You've been invited to join/)).toBeInTheDocument();
    expect(screen.getByText('Dalhousie International Centre')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('new.member@dal.ca');
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
  });

  it('keeps the email as the link set it', async () => {
    const user = userEvent.setup();
    const token = await inviteFor('new.member@dal.ca');
    renderApp(`/signup?invite=${token}`);
    await screen.findByText(/You've been invited to join/);

    await user.type(screen.getByLabelText('Email'), 'other@dal.ca');

    expect(screen.getByLabelText('Email')).toHaveValue('new.member@dal.ca');
  });

  it('creates the account tied to the organisation and uses the link up', async () => {
    const user = userEvent.setup();
    const token = await inviteFor('new.member@dal.ca');
    renderApp(`/signup?invite=${token}`);
    await screen.findByText(/You've been invited to join/);

    await user.type(screen.getByLabelText('Password'), 'abcd1234');
    await user.type(screen.getByLabelText('Confirm password'), 'abcd1234');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    const me = await mockAuthApi.getCurrentUser();
    expect(me.organisation_name).toBe('Dalhousie International Centre');
    await expect(mockAuthApi.checkInvite(token)).rejects.toMatchObject({ status: 400 });
  });

  it('refuses a link for another email', async () => {
    const token = await inviteFor('new.member@dal.ca');

    await expect(
      mockAuthApi.signUp({ email: 'someone.else@dal.ca', password: 'abcd1234', invite: token }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('explains a link that does not work and offers a regular sign-up', async () => {
    renderApp('/signup?invite=not-a-real-link');

    expect(
      await screen.findByRole('heading', { name: "This invitation link doesn't work" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create a regular account' })).toHaveAttribute(
      'href',
      '/signup',
    );
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('still shows the normal sign-up when there is no invite', () => {
    renderApp('/signup');

    expect(screen.getByText('For students starting out in Halifax.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
  });
});
