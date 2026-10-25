import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { signUpActivated } from '../test/signUpActivated';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import {
  addPersonalTask as saveForReal,
  getChecklist,
  mockPersonalTaskNotes,
  resetMockChecklist,
  setMockTaskLibrary,
} from '../api/mockChecklistApi';
import { addDays, formatShortDate } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { formatDisplayDate, todayInHalifax } from '../utils/dates';
import { PERSONAL_TASK_MESSAGES } from '../validation/personalTask';

// Two library tasks, so "X of Y done" starts at "0 of 2 done".
const LIBRARY = [
  {
    id: 1,
    slug: 'sin',
    title: 'Get a SIN',
    short_description: '',
    category: 'legal_immigration',
    priority_group: 'do_now',
    estimated_time_minutes: 30,
    is_international_only: false,
    school_ids: [],
    deadline_type: 'none',
    depends_on: [],
  },
  {
    id: 2,
    slug: 'library',
    title: 'Visit the library',
    short_description: '',
    category: 'settling_in',
    priority_group: 'explore',
    estimated_time_minutes: 15,
    is_international_only: false,
    school_ids: [],
    deadline_type: 'none',
    depends_on: [],
  },
];

const ANSWERS = {
  school_id: 'DAL',
  program: null,
  arrival_date: addDays(todayInHalifax(), -10),
  home_country: 'IN',
  is_international: true,
};

async function onboard() {
  await saveOnboardingAnswers(ANSWERS, 'international');
  await completeOnboarding();
}

async function openChecklist() {
  setMockTaskLibrary(LIBRARY);
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await onboard();
  renderApp('/checklist');
  await screen.findByText(/of \d+ done/);
}

const dialog = () => screen.getByRole('dialog', { name: 'Add a task' });
const addButton = () => screen.getByRole('button', { name: 'Add a task' });
const inDialog = () => within(dialog());
const group = (label) => screen.getByRole('region', { name: new RegExp(`^${label} `) });
const row = (title) => screen.getByText(title, { selector: '.task-row__title' }).closest('li');

async function openDialog(user) {
  await user.click(addButton());
  return dialog();
}

afterEach(() => {
  resetMockChecklist();
});

describe('Add a task (#21, wireframe p. 22)', () => {
  it('opens on top of the checklist with Title, Due date, Notes, Cancel and Add task', async () => {
    const user = userEvent.setup();
    await openChecklist();

    await openDialog(user);

    expect(dialog()).toHaveAttribute('aria-modal', 'true');
    expect(dialog()).toHaveAccessibleDescription('Only you can see tasks you add.');
    expect(inDialog().getByRole('heading', { name: 'Add a task' })).toBeInTheDocument();
    expect(inDialog().getByLabelText('Title')).toHaveValue('');
    expect(inDialog().getByLabelText('Due date (optional)')).toHaveAttribute(
      'placeholder',
      'DD/MM/YYYY',
    );
    expect(inDialog().getByLabelText('Notes (optional)').tagName).toBe('TEXTAREA');
    expect(inDialog().getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(inDialog().getByRole('button', { name: 'Add task' })).toBeEnabled();
    // The checklist is still there underneath.
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();
  });

  it('puts the cursor in Title when it opens', async () => {
    const user = userEvent.setup();
    await openChecklist();

    await openDialog(user);

    expect(inDialog().getByLabelText('Title')).toHaveFocus();
  });

  it('adds a task with just a title: it shows in Do soon, Personal, with no deadline', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Buy winter boots');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const boots = within(row('Buy winter boots'));
    expect(within(group('Do soon')).getByText('Buy winter boots')).toBeInTheDocument();
    expect(boots.getByText('Personal')).toBeInTheDocument();
    expect(boots.getByText('No deadline')).toBeInTheDocument();
    expect(boots.getByText('Not started')).toBeInTheDocument();
    expect(screen.getByText('Added "Buy winter boots" to your checklist.')).toBeVisible();
  });

  it('counts the new task toward progress straight away', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Call home');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(screen.getByText('0 of 3 done')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');
  });

  it('saves a typed due date and notes', async () => {
    const user = userEvent.setup();
    const due = addDays(todayInHalifax(), 20);
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Buy winter boots');
    await user.type(inDialog().getByLabelText('Due date (optional)'), formatDisplayDate(due));
    await user.type(inDialog().getByLabelText('Notes (optional)'), 'Size 9, waterproof');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    const shortDate = formatShortDate(due, todayInHalifax());
    expect(within(row('Buy winter boots')).getByText(`Due ${shortDate}`)).toBeInTheDocument();
    expect(within(group('Do soon')).getByText('Buy winter boots')).toBeInTheDocument();
    const { tasks } = await getChecklist();
    const saved = tasks.find((task) => task.title === 'Buy winter boots');
    expect(saved).toMatchObject({ is_personal: true, due_date: due });
    expect(mockPersonalTaskNotes(SEEDED_EMAIL, saved.id)).toBe('Size 9, waterproof');
  });

  it('picks the due date from the same calendar as onboarding', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Pay rent');
    await user.click(inDialog().getByRole('button', { name: 'Open calendar' }));
    await user.click(inDialog().getByRole('button', { current: 'date' }));

    expect(inDialog().getByLabelText('Due date (optional)')).toHaveValue(
      formatDisplayDate(todayInHalifax()),
    );
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));
    expect(within(row('Pay rent')).getByText(/^Due today · /)).toBeInTheDocument();
  });

  it('moves a task due within 7 days up into Do now, like any task', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Book a haircut');
    await user.type(
      inDialog().getByLabelText('Due date (optional)'),
      formatDisplayDate(addDays(todayInHalifax(), 3)),
    );
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(within(group('Do now')).getByText('Book a haircut')).toBeInTheDocument();
  });

  it('needs a title: shows why, keeps the form open and moves focus to Title', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), '   ');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(inDialog().getByText(PERSONAL_TASK_MESSAGES.titleRequired)).toBeVisible();
    expect(inDialog().getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(inDialog().getByLabelText('Title')).toHaveFocus();
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();

    await user.type(inDialog().getByLabelText('Title'), 'Fixed');
    expect(inDialog().queryByText(PERSONAL_TASK_MESSAGES.titleRequired)).toBeNull();
  });

  it('explains a due date that is not a real date, once the field is left', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);
    const date = inDialog().getByLabelText('Due date (optional)');

    await user.type(date, '31/02/2026');
    expect(inDialog().queryByText(PERSONAL_TASK_MESSAGES.dateInvalid)).toBeNull();
    await user.tab();
    expect(inDialog().getByText(PERSONAL_TASK_MESSAGES.dateInvalid)).toBeVisible();

    await user.type(inDialog().getByLabelText('Title'), 'Pay rent');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));
    expect(dialog()).toBeInTheDocument();
    expect(date).toHaveFocus();
    expect(screen.queryByText('Pay rent', { selector: '.task-row__title' })).toBeNull();
  });

  it('Cancel closes without adding anything and returns focus to Add a task', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Never mind');
    await user.click(inDialog().getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Never mind')).toBeNull();
    expect(addButton()).toHaveFocus();
    expect((await getChecklist()).tasks).toHaveLength(2);
  });

  it('Escape closes it too, but first closes an open calendar', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);

    await user.click(inDialog().getByRole('button', { name: 'Open calendar' }));
    await user.keyboard('{Escape}');
    expect(dialog()).toBeInTheDocument();
    expect(inDialog().queryByRole('group', { name: 'Choose a date' })).toBeNull();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(addButton()).toHaveFocus();
  });

  it('keeps keyboard focus inside the form', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);
    const title = inDialog().getByLabelText('Title');
    const addTask = inDialog().getByRole('button', { name: 'Add task' });

    await user.tab({ shift: true });
    expect(addTask).toHaveFocus();
    await user.tab();
    expect(title).toHaveFocus();
  });

  it('starts empty every time it opens', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);
    await user.type(inDialog().getByLabelText('Title'), 'Half typed');
    await user.click(inDialog().getByRole('button', { name: 'Cancel' }));

    await openDialog(user);

    expect(inDialog().getByLabelText('Title')).toHaveValue('');
  });

  it('keeps what was typed and says so when the task cannot be saved', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'addPersonalTask').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Buy winter boots');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(await inDialog().findByRole('alert')).toHaveTextContent(
      "We couldn't add your task. Please try again.",
    );
    expect(inDialog().getByLabelText('Title')).toHaveValue('Buy winter boots');
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();

    await user.click(inDialog().getByRole('button', { name: 'Add task' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row('Buy winter boots')).toBeInTheDocument();
  });

  it('shows Adding… and blocks a double submit while saving', async () => {
    const user = userEvent.setup();
    let finish;
    // Hold the save until the test says so, then save for real.
    vi.spyOn(checklistApi, 'addPersonalTask').mockImplementationOnce((values) =>
      new Promise((resolve) => (finish = resolve)).then(() => saveForReal(values)),
    );
    await openChecklist();
    await openDialog(user);

    await user.type(inDialog().getByLabelText('Title'), 'Call home');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));

    expect(inDialog().getByRole('button', { name: 'Adding…' })).toBeDisabled();
    expect(inDialog().getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(checklistApi.addPersonalTask).toHaveBeenCalledTimes(1);
    finish();
    expect(await screen.findByText('Call home', { selector: '.task-row__title' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is still there after logging out and back in', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);
    await user.type(inDialog().getByLabelText('Title'), 'Buy winter boots');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));
    cleanup();

    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/checklist');

    expect(await screen.findByText('Buy winter boots')).toBeInTheDocument();
    expect(screen.getByText('0 of 3 done')).toBeInTheDocument();
  });

  it('is never shown to another student', async () => {
    const user = userEvent.setup();
    await openChecklist();
    await openDialog(user);
    await user.type(inDialog().getByLabelText('Title'), 'My private errand');
    await user.click(inDialog().getByRole('button', { name: 'Add task' }));
    cleanup();

    await logOut();
    await signUpActivated({ email: 'friend@dal.ca' });
    await onboard();
    renderApp('/checklist');

    expect(await screen.findByText('0 of 2 done')).toBeInTheDocument();
    expect(screen.queryByText('My private errand')).toBeNull();
  });
});
