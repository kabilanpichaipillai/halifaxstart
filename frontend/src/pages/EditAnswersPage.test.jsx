import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';
import {
  getCurrentUser,
  logIn,
  logOut,
  SEEDED_EMAIL,
  SEEDED_PASSWORD,
  updateProfile,
} from '../api/mockAuthApi';
import {
  completeOnboarding,
  getOnboarding,
  saveOnboardingAnswers,
} from '../api/mockOnboardingApi';
import { addDays } from '../checklist/rules';
import { addYears, formatDisplayDate, todayInHalifax } from '../utils/dates';

const ARRIVAL = addDays(todayInHalifax(), -60);

function row(label) {
  return screen.getByText(label, { selector: '.profile-field__label' }).closest('li');
}

async function openAnswers() {
  renderApp('/profile/answers');
  await screen.findByRole('list', { name: 'Your Halifax start' });
}

const labelsIn = (listName) =>
  within(screen.getByRole('list', { name: listName }))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.profile-field__label').textContent);

beforeEach(async () => {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: 'Master of Applied Computer Science',
      arrival_date: ARRIVAL,
      home_country: 'NG',
      is_international: true,
    },
    'international',
  );
  await completeOnboarding();
});

describe('Edit my answers page (#14)', () => {
  it('opens from Profile → Edit my answers and leads back to Profile', async () => {
    const user = userEvent.setup();
    renderApp('/profile');

    const menu = await screen.findByRole('list', { name: 'Profile menu' });
    await user.click(within(menu).getByRole('link', { name: 'Edit my answers' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit my answers' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: '← Profile' }));
    expect(await screen.findByRole('list', { name: 'Profile menu' })).toBeVisible();
  });

  it('shows the saved onboarding answers in the wireframe order, with the email read only', async () => {
    await openAnswers();

    // #165: account details and the answers that drive the checklist sit in two cards.
    expect(labelsIn('Account')).toEqual(['Display name', 'Email']);
    expect(labelsIn('Your Halifax start')).toEqual([
      'School',
      'Program',
      'Arrival date',
      'Home country',
      'International student',
    ]);
    expect(within(row('School')).getByText('Dalhousie University')).toBeVisible();
    expect(within(row('Arrival date')).getByText(formatDisplayDate(ARRIVAL))).toBeVisible();
    expect(within(row('Home country')).getByText('Nigeria')).toBeVisible();
    expect(within(row('International student')).getByText('Yes')).toBeVisible();

    const email = row('Email');
    expect(within(email).getByText(SEEDED_EMAIL)).toBeVisible();
    // Read only: no Edit or Add, as in the wireframe.
    expect(within(email).queryByRole('button')).toBeNull();
  });

  it('saves an edit through the onboarding API and keeps the resume step', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit program' }));
    const input = screen.getByLabelText('Program');
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'Bachelor of Commerce');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('Program')).findByText('Bachelor of Commerce')).toBeVisible();
    expect(within(row('Program')).getByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByRole('button', { name: 'Edit program' })).toHaveFocus();
    await expect(getOnboarding()).resolves.toMatchObject({
      answers: { program: 'Bachelor of Commerce' },
      current_step: 'international',
      completed: true,
    });
  });

  it('clears the program when it is saved empty', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit program' }));
    await user.clear(screen.getByLabelText('Program'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('Program')).findByText('Not set')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add program' })).toBeVisible();
  });

  it('changes the school and saves the school id', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit school' }));
    await user.selectOptions(screen.getByLabelText('School'), "Saint Mary's University");
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('School')).findByText("Saint Mary's University")).toBeVisible();
    expect((await getOnboarding()).answers.school_id).toBe('SMU');
  });

  it('saves the display name to the account (#155)', async () => {
    const user = userEvent.setup();
    await openAnswers();

    expect(screen.queryByText("Your display name isn't saved to your account yet.")).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add display name' }));
    await user.type(screen.getByLabelText('Display name'), 'Amara');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('Display name')).findByText('Amara')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit display name' })).toBeVisible();
    expect((await getCurrentUser()).display_name).toBe('Amara');
  });

  it('shows the saved display name when the page opens (#155)', async () => {
    await updateProfile({ displayName: 'Amara' });

    await openAnswers();

    expect(within(row('Display name')).getByText('Amara')).toBeVisible();
  });

  it('cancel keeps the value that was shown and saves nothing', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit program' }));
    await user.clear(screen.getByLabelText('Program'));
    await user.type(screen.getByLabelText('Program'), 'Something else');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(within(row('Program')).getByText('Master of Applied Computer Science')).toBeVisible();
    expect((await getOnboarding()).answers.program).toBe('Master of Applied Computer Science');
  });

  it('will not save an empty school', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit school' }));
    await user.selectOptions(screen.getByLabelText('School'), '');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Choose your school.')).toBeVisible();
    expect(screen.getByLabelText('School')).toHaveAttribute('aria-invalid', 'true');
    expect((await getOnboarding()).answers.school_id).toBe('DAL');
  });

  it('will not save an arrival date more than a year away', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit arrival date' }));
    const input = screen.getByLabelText('Arrival date');
    await user.clear(input);
    await user.type(input, formatDisplayDate(addYears(todayInHalifax(), 2)));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText(/more than a year away/)).toBeVisible();
    expect((await getOnboarding()).answers.arrival_date).toBe(ARRIVAL);
  });

  it('switches the international answer with Yes/No', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit international student' }));
    await user.click(screen.getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await within(row('International student')).findByText('No')).toBeVisible();
    expect((await getOnboarding()).answers.is_international).toBe(false);
  });

  it('shows an error and stays in edit mode when saving fails', async () => {
    const user = userEvent.setup();
    await openAnswers();
    // The session ends behind the page's back, so the save is refused (401).
    await logOut();

    await user.click(screen.getByRole('button', { name: 'Edit program' }));
    await user.type(screen.getByLabelText('Program'), ' (part-time)');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Something went wrong. Please try again.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('Escape cancels editing', async () => {
    const user = userEvent.setup();
    await openAnswers();

    await user.click(screen.getByRole('button', { name: 'Edit program' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit program' })).toHaveFocus();
  });

  it('puts Redo onboarding on the answers card and warns that edits update the checklist', async () => {
    await openAnswers();

    const answers = screen.getByRole('region', { name: 'Your Halifax start' });
    expect(within(answers).getByRole('link', { name: 'Redo onboarding' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    expect(within(answers).getByText(/updates your checklist and deadlines/)).toBeVisible();
  });

  it('leaves Log out and the settings links to the Profile page (#165)', async () => {
    await openAnswers();

    // Profile already has Log out, Notifications and Emergency contacts one click back.
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Notification settings' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Emergency numbers' })).toBeNull();
  });
});
