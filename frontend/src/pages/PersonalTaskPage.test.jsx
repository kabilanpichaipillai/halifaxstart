import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { signUpActivated } from '../test/signUpActivated';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import {
  addMockPersonalTask,
  resetMockChecklist,
  setMockTaskLibrary,
} from '../api/mockChecklistApi';
import { addDays, formatShortDate } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { formatDisplayDate, todayInHalifax } from '../utils/dates';

// One library task so the checklist has a normal row too.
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
];

async function signInOnboarded() {
  setMockTaskLibrary(LIBRARY);
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: null,
      arrival_date: addDays(todayInHalifax(), -10),
      home_country: 'IN',
      is_international: true,
    },
    'international',
  );
  await completeOnboarding();
}

function addBoots(overrides = {}) {
  return addMockPersonalTask(SEEDED_EMAIL, {
    title: 'Buy winter boots',
    due_date: addDays(todayInHalifax(), 20),
    notes: 'Check the student union sale first.',
    ...overrides,
  });
}

const title = (name) => screen.findByRole('heading', { level: 1, name });

afterEach(() => {
  resetMockChecklist();
});

describe('Status selector on a personal task (#21, p. 26)', () => {
  const optionNames = () =>
    within(screen.getByRole('group', { name: 'Status' }))
      .getAllByRole('radio')
      .map((radio) => radio.closest('label').textContent);
  const savedStatus = async (id) => (await checklistApi.getPersonalTask(id)).status;

  it('offers Not started · In progress · Done, with no Applied', async () => {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    expect(optionNames()).toEqual(['Not started', 'In progress', 'Done']);
    expect(screen.queryByRole('radio', { name: 'Applied' })).toBeNull();
  });

  it('saves the new status straight away and says so', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    await user.click(screen.getByRole('radio', { name: 'In progress' }));

    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
    expect(await screen.findByText('Status saved: In progress.')).toBeVisible();
    expect(await savedStatus(task.id)).toBe('in_progress');
  });

  it('shows the new status on the checklist and counts it towards progress', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    await user.click(screen.getByRole('radio', { name: 'Done' }));
    await screen.findByText('Status saved: Done.');
    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));

    const boots = (await screen.findByText('Buy winter boots')).closest('li');
    expect(boots).toHaveClass('task-row--done');
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument();
  });

  it('keeps the status after logging out and back in', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');
    await user.click(screen.getByRole('radio', { name: 'In progress' }));
    await screen.findByText('Status saved: In progress.');
    cleanup();

    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp(`/tasks/personal/${task.id}`);

    await title('Buy winter boots');
    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
  });

  it('puts the old status back and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'updatePersonalTaskStatus').mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    await user.click(screen.getByRole('radio', { name: 'Done' }));

    expect(await screen.findByText("We couldn't save that. Please try again.")).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
    expect(await savedStatus(task.id)).toBe('not_started');
  });

  it('has no Mark done button (not on the personal task wireframe)', async () => {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    expect(screen.queryByRole('button', { name: 'Mark done' })).toBeNull();
  });
});

describe('Edit a personal task (#21, p. 26)', () => {
  const editDialog = () => within(screen.getByRole('dialog', { name: 'Edit task' }));

  async function openEdit(user, overrides) {
    await signInOnboarded();
    const task = addBoots(overrides);
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    return task;
  }

  it('reopens the Add a task form, filled in with the title, date and notes', async () => {
    const user = userEvent.setup();
    const due = addDays(todayInHalifax(), 20);
    await openEdit(user, { due_date: due });

    const form = editDialog();
    expect(form.getByLabelText('Title')).toHaveValue('Buy winter boots');
    expect(form.getByLabelText('Due date (optional)')).toHaveValue(formatDisplayDate(due));
    expect(form.getByLabelText('Notes (optional)')).toHaveValue(
      'Check the student union sale first.',
    );
    expect(form.getByText('Only you can see tasks you add.')).toBeInTheDocument();
    expect(form.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(form.getByLabelText('Title')).toHaveFocus();
  });

  it('leaves the date empty for a task without one', async () => {
    const user = userEvent.setup();
    await openEdit(user, { due_date: null });

    expect(editDialog().getByLabelText('Due date (optional)')).toHaveValue('');
  });

  it('saves the changes, shows them on the page and on the checklist', async () => {
    const user = userEvent.setup();
    const task = await openEdit(user);
    const form = editDialog();

    await user.clear(form.getByLabelText('Title'));
    await user.type(form.getByLabelText('Title'), 'Buy snow boots');
    await user.clear(form.getByLabelText('Due date (optional)'));
    await user.clear(form.getByLabelText('Notes (optional)'));
    await user.type(form.getByLabelText('Notes (optional)'), 'Size 10');
    await user.click(form.getByRole('button', { name: 'Save changes' }));

    expect(await title('Buy snow boots')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Changes saved.')).toBeVisible();
    expect(screen.getByText('No deadline')).toBeInTheDocument();
    expect(screen.getByText('Size 10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus();
    expect(await checklistApi.getPersonalTask(task.id)).toMatchObject({
      title: 'Buy snow boots',
      due_date: null,
      notes: 'Size 10',
    });

    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));
    expect(await screen.findByText('Buy snow boots')).toBeInTheDocument();
    expect(screen.queryByText('Buy winter boots')).toBeNull();
  });

  it('keeps the status when the task is edited', async () => {
    const user = userEvent.setup();
    const task = await openEdit(user, { status: 'in_progress' });

    await user.type(editDialog().getByLabelText('Title'), '!');
    await user.click(editDialog().getByRole('button', { name: 'Save changes' }));

    expect(await title('Buy winter boots!')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
    expect((await checklistApi.getPersonalTask(task.id)).status).toBe('in_progress');
  });

  it('checks the form like Add a task: a title is needed', async () => {
    const user = userEvent.setup();
    const task = await openEdit(user);

    await user.clear(editDialog().getByLabelText('Title'));
    await user.click(editDialog().getByRole('button', { name: 'Save changes' }));

    expect(editDialog().getByText('Give your task a title.')).toBeVisible();
    expect((await checklistApi.getPersonalTask(task.id)).title).toBe('Buy winter boots');
  });

  it('Cancel and Escape close the form without saving, back on Edit', async () => {
    const user = userEvent.setup();
    const task = await openEdit(user);

    await user.type(editDialog().getByLabelText('Title'), ' and gloves');
    await user.click(editDialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(editDialog().getByLabelText('Title')).toHaveValue('Buy winter boots');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    expect(screen.getByRole('heading', { level: 1, name: 'Buy winter boots' })).toBeInTheDocument();
    expect((await checklistApi.getPersonalTask(task.id)).title).toBe('Buy winter boots');
  });

  it('stays open with what was typed when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'updatePersonalTask').mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    await openEdit(user);

    await user.type(editDialog().getByLabelText('Title'), '!');
    await user.click(editDialog().getByRole('button', { name: 'Save changes' }));

    expect(await editDialog().findByRole('alert')).toHaveTextContent(
      "We couldn't save your changes. Please try again.",
    );
    expect(editDialog().getByLabelText('Title')).toHaveValue('Buy winter boots!');
    expect(screen.getByRole('heading', { level: 1, name: 'Buy winter boots' })).toBeInTheDocument();
  });
});

describe('Delete a personal task (#21, p. 26)', () => {
  const confirmDialog = () => within(screen.getByRole('alertdialog', { name: 'Delete this task?' }));

  async function openDelete(user) {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    return task;
  }

  it('asks once before removing it, starting on Cancel', async () => {
    const user = userEvent.setup();
    const task = await openDelete(user);

    expect(
      confirmDialog().getByText(
        '"Buy winter boots" will be removed from your checklist. You can\'t undo this.',
      ),
    ).toBeInTheDocument();
    expect(confirmDialog().getByRole('button', { name: 'Cancel' })).toHaveFocus();
    // Nothing is deleted just by opening it.
    expect((await checklistApi.getPersonalTask(task.id)).title).toBe('Buy winter boots');
  });

  it('removes it, goes back to the checklist and says so', async () => {
    const user = userEvent.setup();
    const task = await openDelete(user);

    await user.click(confirmDialog().getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Deleted "Buy winter boots".')).toBeVisible();
    expect(screen.getByText(/^0 of 1 done$/)).toBeInTheDocument();
    expect(screen.queryByText('Buy winter boots', { selector: '.task-row__title' })).toBeNull();
    await expect(checklistApi.getPersonalTask(task.id)).rejects.toMatchObject({ status: 404 });
  });

  it('a link to the deleted task then says it can’t be found', async () => {
    const user = userEvent.setup();
    const task = await openDelete(user);
    await user.click(confirmDialog().getByRole('button', { name: 'Delete' }));
    await screen.findByText('Deleted "Buy winter boots".');
    cleanup();

    renderApp(`/tasks/personal/${task.id}`);

    expect(await title("We can't find this task")).toBeInTheDocument();
  });

  it('Cancel and Escape keep the task, back on Delete', async () => {
    const user = userEvent.setup();
    const task = await openDelete(user);

    await user.click(confirmDialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();

    expect((await checklistApi.getPersonalTask(task.id)).title).toBe('Buy winter boots');
  });

  it('keeps Tab inside the question', async () => {
    const user = userEvent.setup();
    await openDelete(user);

    await user.tab();
    expect(confirmDialog().getByRole('button', { name: 'Delete' })).toHaveFocus();
    await user.tab();
    expect(confirmDialog().getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('stays open and says so when deleting fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'deletePersonalTask').mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    const task = await openDelete(user);

    await user.click(confirmDialog().getByRole('button', { name: 'Delete' }));

    expect(await confirmDialog().findByRole('alert')).toHaveTextContent(
      "We couldn't delete your task. Please try again.",
    );
    expect((await checklistApi.getPersonalTask(task.id)).title).toBe('Buy winter boots');
  });
});

describe('Personal task page (#21, wireframe p. 26)', () => {
  it('opens when a personal task is tapped on the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    addBoots();
    renderApp('/checklist');

    await user.click(await screen.findByText('Buy winter boots'));

    expect(await title('Buy winter boots')).toBeInTheDocument();
  });

  it('shows the title, Personal tag, due date, privacy line, status and notes', async () => {
    await signInOnboarded();
    const due = addDays(todayInHalifax(), 20);
    const boots = addBoots({ due_date: due });
    renderApp(`/tasks/personal/${boots.id}`);

    expect(await title('Buy winter boots')).toBeInTheDocument();
    expect(screen.getByText('Personal')).toHaveClass('tag');
    expect(screen.getByText(`Due ${formatShortDate(due, todayInHalifax())}`)).toBeInTheDocument();
    expect(screen.getByText('Only you can see this task.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
    const notes = screen.getByRole('region', { name: 'Notes' });
    expect(within(notes).getByText('Check the student union sale first.')).toBeInTheDocument();
  });

  it('says "No deadline" and "No notes." when those were left empty', async () => {
    await signInOnboarded();
    const task = addMockPersonalTask(SEEDED_EMAIL, { title: 'Call home' });
    renderApp(`/tasks/personal/${task.id}`);

    expect(await title('Call home')).toBeInTheDocument();
    expect(screen.getByText('No deadline')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Notes' })).getByText('No notes.')).toBeVisible();
  });

  it('keeps the line breaks in the notes', async () => {
    await signInOnboarded();
    const task = addBoots({ notes: 'Size 9\nWaterproof' });
    renderApp(`/tasks/personal/${task.id}`);

    await title('Buy winter boots');
    const notes = screen.getByText(/Size 9/);
    expect(notes.textContent).toBe('Size 9\nWaterproof');
    expect(notes).toHaveClass('task-page__notes');
  });

  it('shows an overdue date in red with the Overdue chip, in words', async () => {
    await signInOnboarded();
    const task = addBoots({ due_date: addDays(todayInHalifax(), -2) });
    renderApp(`/tasks/personal/${task.id}`);

    await title('Buy winter boots');
    expect(screen.getByText(/^Was due /)).toHaveClass('task-row__due--overdue');
    expect(screen.getByText('Overdue')).toHaveClass('chip--overdue');
  });

  it('shows a date within 3 days in orange with the number of days', async () => {
    await signInOnboarded();
    const task = addBoots({ due_date: addDays(todayInHalifax(), 2) });
    renderApp(`/tasks/personal/${task.id}`);

    await title('Buy winter boots');
    expect(screen.getByText(/^Due in 2 days · /)).toHaveClass('task-row__due--warning');
  });

  it('shows the status set on the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    addBoots();
    renderApp('/checklist');

    await user.click(
      await screen.findByRole('checkbox', { name: 'Mark Buy winter boots as done' }),
    );
    await user.click(screen.getByText('Buy winter boots'));

    expect(await title('Buy winter boots')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Done' })).toBeChecked();
  });

  it('shows the notes typed into Add a task', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/checklist');

    await user.click(await screen.findByRole('button', { name: 'Add a task' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a task' });
    await user.type(within(dialog).getByLabelText('Title'), 'Pay rent');
    await user.type(within(dialog).getByLabelText('Notes (optional)'), 'E-transfer to landlord');
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }));
    await user.click(await screen.findByText('Pay rent', { selector: '.task-row__title' }));

    expect(await title('Pay rent')).toBeInTheDocument();
    expect(screen.getByText('E-transfer to landlord')).toBeInTheDocument();
  });

  it('goes back to the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));

    expect(await screen.findByText(/of \d+ done/)).toBeInTheDocument();
  });

  it('is the simpler page: no Applied, office, source or feedback', async () => {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    expect(screen.queryByText('Applied')).toBeNull();
    expect(screen.queryByText(/Where to go|Source|Last verified|Was this helpful/)).toBeNull();
  });

  it('keeps the app shell: Emergency icon and bottom navigation', async () => {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');

    expect(screen.getByRole('link', { name: 'Emergency contacts' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it("says it can't find a task that doesn't exist", async () => {
    await signInOnboarded();
    renderApp('/tasks/personal/42');

    expect(await title("We can't find this task")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to checklist' })).toHaveAttribute(
      'href',
      '/checklist',
    );
  });

  it("treats a link that isn't a task number the same way, without asking the server", async () => {
    const spy = vi.spyOn(checklistApi, 'getPersonalTask');
    await signInOnboarded();
    renderApp('/tasks/personal/buy-winter-boots');

    expect(await title("We can't find this task")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("never shows another student's task, and doesn't hint that it exists", async () => {
    await signInOnboarded();
    const task = addBoots({ title: 'My private errand', notes: 'Secret note' });
    await logOut();
    await signUpActivated({ email: 'friend@dal.ca' });
    renderApp(`/tasks/personal/${task.id}`);

    expect(await title("We can't find this task")).toBeInTheDocument();
    expect(screen.queryByText(/My private errand|Secret note/)).toBeNull();
  });

  it('sends a signed-out visitor to sign in', async () => {
    renderApp('/tasks/personal/1');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('offers Retry when the task cannot load', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const task = addBoots();
    vi.spyOn(checklistApi, 'getPersonalTask').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp(`/tasks/personal/${task.id}`);

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this task.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await title('Buy winter boots')).toBeInTheDocument();
  });

  it('still shows the task after logging out and back in', async () => {
    await signInOnboarded();
    const task = addBoots();
    renderApp(`/tasks/personal/${task.id}`);
    await title('Buy winter boots');
    cleanup();

    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp(`/tasks/personal/${task.id}`);

    expect(await title('Buy winter boots')).toBeInTheDocument();
  });

  it('sends library tasks to their own task page instead (#18)', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/checklist');

    await user.click(await screen.findByText('Get a SIN'));

    expect(await title('Get a SIN')).toBeInTheDocument();
    expect(screen.queryByText('Only you can see this task.')).toBeNull();
  });
});
