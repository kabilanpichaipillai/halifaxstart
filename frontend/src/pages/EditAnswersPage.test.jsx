import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { addYears, formatDisplayDate, todayInHalifax } from '../utils/dates';

function row(label) {
  return screen.getByText(label, { selector: '.profile-field__label' }).closest('li');
}

beforeEach(async () => {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
});

describe('Edit my answers page (#14, UI only)', () => {
  it('opens from Profile → Edit my answers and leads back to Profile', async () => {
    const user = userEvent.setup();
    renderApp('/profile');

    const menu = await screen.findByRole('list', { name: 'Profile menu' });
    await user.click(within(menu).getByRole('link', { name: 'Edit my answers' }));
    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: '← Profile' }));
    expect(await screen.findByRole('list', { name: 'Profile menu' })).toBeVisible();
  });

  it('shows the seven items in the wireframe order, with the email read only', async () => {
    renderApp('/profile/answers');
    await screen.findByRole('heading', { name: 'Your profile' });

    const labels = within(screen.getByRole('list', { name: 'Your details' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.profile-field__label').textContent);
    expect(labels).toEqual([
      'Display name',
      'Email',
      'School',
      'Program',
      'Arrival date',
      'Home country',
      'International student',
    ]);
    const email = row('Email');
    expect(within(email).getByText(SEEDED_EMAIL)).toBeVisible();
    expect(within(email).getByText("Can't be changed")).toBeVisible();
    expect(within(email).queryByRole('button')).toBeNull();
  });

  it('offers Add for an empty display name and Edit for the answered fields', async () => {
    renderApp('/profile/answers');
    await screen.findByRole('heading', { name: 'Your profile' });

    const displayName = row('Display name');
    expect(within(displayName).getByText('Not set')).toBeVisible();
    expect(within(displayName).getByRole('button', { name: 'Add display name' })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Edit / })).toHaveLength(5);
    expect(within(row('Home country')).getByText('Nigeria')).toBeVisible();
  });

  it('saves an edit and shows the new value', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit program' }));
    const input = screen.getByLabelText('Program');
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'Bachelor of Commerce');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('Program')).findByText('Bachelor of Commerce')).toBeVisible();
    expect(within(row('Program')).getByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByRole('button', { name: 'Edit program' })).toHaveFocus();
  });

  it('adds a display name, after which the row offers Edit', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Add display name' }));
    await user.type(screen.getByLabelText('Display name'), 'Amara');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('Display name')).findByText('Amara')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit display name' })).toBeVisible();
  });

  it('cancel keeps the value that was shown', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit program' }));
    await user.clear(screen.getByLabelText('Program'));
    await user.type(screen.getByLabelText('Program'), 'Something else');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(within(row('Program')).getByText('Master of Applied Computer Science')).toBeVisible();
    expect(screen.queryByText('Something else')).toBeNull();
  });

  it('will not save an empty school', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit school' }));
    await user.selectOptions(screen.getByLabelText('School'), '');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Choose your school.')).toBeVisible();
    expect(screen.getByLabelText('School')).toHaveAttribute('aria-invalid', 'true');

    await user.selectOptions(screen.getByLabelText('School'), "Saint Mary's University");
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(row('School')).findByText("Saint Mary's University")).toBeVisible();
  });

  it('will not save an arrival date more than two years away', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit arrival date' }));
    const input = screen.getByLabelText('Arrival date');
    await user.clear(input);
    await user.type(input, formatDisplayDate(addYears(todayInHalifax(), 3)));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText(/more than two years away/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
  });

  it('switches the international answer with Yes/No cards', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit international student' }));
    await user.click(screen.getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('International student')).findByText('No')).toBeVisible();
  });

  it('Escape cancels editing', async () => {
    const user = userEvent.setup();
    renderApp('/profile/answers');

    await user.click(await screen.findByRole('button', { name: 'Edit program' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit program' })).toHaveFocus();
  });

  it('has Redo onboarding, Log out and the two links from the wireframe', async () => {
    renderApp('/profile/answers');

    expect(await screen.findByRole('link', { name: 'Redo onboarding' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeVisible();
    const links = screen.getByRole('list', { name: 'More settings' });
    expect(within(links).getByRole('link', { name: 'Notification settings' })).toHaveAttribute(
      'href',
      '/settings/notifications',
    );
    expect(within(links).getByRole('link', { name: 'Emergency numbers' })).toHaveAttribute(
      'href',
      '/emergency',
    );
  });
});
