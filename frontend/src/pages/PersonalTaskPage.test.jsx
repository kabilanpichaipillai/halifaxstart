import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import {
  addMockPersonalTask,
  resetMockChecklist,
  setMockTaskLibrary,
} from '../api/mockChecklistApi';
import { addDays, formatShortDate } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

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
    expect(screen.getByText('Not started')).toBeInTheDocument();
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
    expect(await screen.findByText('Done')).toBeInTheDocument();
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
    await signUp({ email: 'friend@dal.ca', password: 'abcd1234' });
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
