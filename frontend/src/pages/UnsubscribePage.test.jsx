import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { notificationsApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { unsubscribeTokenFor } from '../api/mockNotificationsApi';
import { renderApp } from '../test/renderApp';

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
const link = (type, token = unsubscribeTokenFor(SEEDED_EMAIL)) =>
  `/unsubscribe?${new URLSearchParams({ token, type })}`;

describe('Unsubscribe page (#186, the link in every email footer)', () => {
  it('turns off that email type without logging in', async () => {
    renderApp(link('deadline_reminders'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'You’re unsubscribed' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('You won’t get deadline reminder emails any more.'),
    ).toBeInTheDocument();

    await signIn();
    expect(await notificationsApi.getNotificationSettings()).toEqual({
      deadline_reminders: false,
      next_step_emails: true,
      weekly_summary: true,
    });
  });

  it.each([
    ['next_step_emails', 'You won’t get next-step emails any more.'],
    ['weekly_summary', 'You won’t get the weekly summary any more.'],
  ])('names the email type it turned off (%s)', async (type, text) => {
    renderApp(link(type));

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('links to Manage all notifications', async () => {
    renderApp(link('weekly_summary'));

    expect(await screen.findByRole('link', { name: 'Manage all notifications' })).toHaveAttribute(
      'href',
      '/settings/notifications',
    );
  });

  it('says so when the link is not valid, and still offers the settings', async () => {
    renderApp(link('weekly_summary', 'not-a-real-token'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This link doesn’t work' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage all notifications' })).toBeInTheDocument();
  });

  it('does not call the API for a link with a part missing', async () => {
    const unsubscribe = vi.spyOn(notificationsApi, 'unsubscribe');
    renderApp('/unsubscribe?type=weekly_summary');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This link doesn’t work' }),
    ).toBeInTheDocument();
    expect(unsubscribe).not.toHaveBeenCalled();
  });

  it('offers Try again when the server can’t be reached', async () => {
    const user = userEvent.setup();
    const unsubscribe = vi
      .spyOn(notificationsApi, 'unsubscribe')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp(link('weekly_summary'));

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'You’re unsubscribed' }),
    ).toBeInTheDocument();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
