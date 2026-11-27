import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import {
  addMockPersonalTask,
  getChecklist,
  resetMockChecklist,
  setMockTaskLibrary,
  updateTaskStatus,
} from '../api/mockChecklistApi';
import { addDays } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

// Arrived 10 days ago, so a task with offset N is due in N − 10 days.
const ARRIVED_DAYS_AGO = 10;

function libraryTask(id, title, priorityGroup, dueInDays, overrides = {}) {
  return {
    id,
    slug: `task-${id}`,
    title,
    short_description: '',
    category: 'settling_in',
    priority_group: priorityGroup,
    estimated_time_minutes: 30,
    is_international_only: false,
    school_ids: [],
    deadline_type: dueInDays === null ? 'none' : 'arrival_relative',
    deadline_days_offset: dueInDays === null ? undefined : dueInDays + ARRIVED_DAYS_AGO,
    depends_on: [],
    ...overrides,
  };
}

const LIBRARY = [
  libraryTask(1, 'Get a SIN', 'do_now', -3),
  libraryTask(2, 'Get a phone plan', 'do_now', 2, { estimated_time_minutes: 45 }),
  libraryTask(3, 'Open a bank account', 'do_soon', 20, {
    estimated_time_minutes: 60,
    depends_on: ['task-1'],
  }),
  libraryTask(4, 'Apply for MSI', 'do_soon', 5),
  libraryTask(5, 'Pick up your U-Pass', 'do_soon', 25),
  libraryTask(6, 'Visit the library', 'explore', null, { estimated_time_minutes: 15 }),
  libraryTask(7, 'File your taxes', 'later', null, { estimated_time_minutes: 120 }),
];

async function signInOnboarded(library = LIBRARY) {
  setMockTaskLibrary(library);
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: null,
      arrival_date: addDays(todayInHalifax(), -ARRIVED_DAYS_AGO),
      home_country: 'IN',
      is_international: true,
    },
    'international',
  );
  await completeOnboarding();
}

async function openChecklist() {
  renderApp('/checklist');
  await screen.findByText(/of \d+ done/);
}

const group = (label) => screen.getByRole('region', { name: new RegExp(`^${label} `) });
const groupToggle = (label) => within(group(label)).getByRole('button');
const rowTitles = (label) =>
  within(group(label))
    .queryAllByRole('listitem')
    .map((item) => item.querySelector('.task-row__title').textContent);
const row = (title) => screen.getByText(title, { selector: '.task-row__title' }).closest('li');
const tick = (title) => screen.getByRole('checkbox', { name: `Mark ${title} as done` });

afterEach(() => {
  resetMockChecklist();
});

describe('Checklist home', () => {
  it('shows the greeting, "X of Y done" and the progress bar', async () => {
    await signInOnboarded();
    await updateTaskStatus(6, 'done');
    await openChecklist();

    expect(screen.getByRole('heading', { level: 1, name: 'My checklist' })).toBeInTheDocument();
    expect(screen.getByText('Hi there')).toBeInTheDocument();
    expect(screen.getByText('1 of 7 done')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: '1 of 7 done' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '7');
  });

  it('keeps the app shell: Checklist · Ask · Profile and the Emergency icon in the header', async () => {
    await signInOnboarded();
    await openChecklist();

    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Emergency contacts' })).toHaveAttribute(
      'href',
      '/emergency',
    );
    // Wireframes pp. 16 and 21: the links sit in the header (a phone shows them as a bottom bar).
    const nav = within(header).getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Checklist',
      'Ask',
      'Profile',
    ]);
    expect(within(nav).getByRole('link', { name: 'Checklist' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows the four groups in order, each with its count', async () => {
    await signInOnboarded();
    await openChecklist();

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '▾Do now3 tasks',
      '▾Do soon2 tasks',
      '▾Explore1 task',
      '▾Later1 task',
    ]);
    expect(rowTitles('Do now')).toEqual(['Get a SIN', 'Get a phone plan', 'Apply for MSI']);
    expect(rowTitles('Do soon')).toEqual(['Open a bank account', 'Pick up your U-Pass']);
  });

  it('puts a task due in 5 days in Do now even though its group is Do soon', async () => {
    await signInOnboarded();
    await openChecklist();

    expect(within(group('Do now')).getByText('Apply for MSI')).toBeInTheDocument();
    expect(within(group('Do soon')).queryByText('Apply for MSI')).toBeNull();
  });

  it('shows the 5 things on each row, with a red Overdue chip on late tasks', async () => {
    await signInOnboarded();
    await openChecklist();

    const sin = within(row('Get a SIN'));
    expect(sin.getByText('Overdue')).toHaveClass('chip--overdue');
    expect(sin.getByText(/^Was due /)).toHaveClass('task-row__due--overdue');
    expect(sin.getByText('Not started')).toBeInTheDocument();
    expect(sin.getByText('30 min')).toBeInTheDocument();

    const phone = within(row('Get a phone plan'));
    expect(phone.getByText(/^Due in 2 days · /)).toHaveClass('task-row__due--warning');
    expect(phone.queryByText('Overdue')).toBeNull();
    expect(phone.queryByText('(locked)')).toBeNull();
    expect(phone.getByText('45 min')).toBeInTheDocument();

    const bank = within(row('Open a bank account'));
    expect(bank.getByText('(locked)')).toBeInTheDocument();
    expect(bank.getByText('Finish Get a SIN first')).toBeInTheDocument();
    expect(bank.getByText(/^Due \d+ [A-Z][a-z]{2}/)).toHaveClass('task-row__due--ok');
    expect(bank.getByText('1 h')).toBeInTheDocument();

    const library = within(row('Visit the library'));
    expect(library.getByText('No deadline')).toBeInTheDocument();
    expect(library.getByText('15 min')).toBeInTheDocument();
  });

  it('starts with every group open, Explore and Later included; each can be closed and reopened', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    for (const label of ['Do now', 'Do soon', 'Explore', 'Later']) {
      expect(groupToggle(label)).toHaveAttribute('aria-expanded', 'true');
    }
    expect(screen.getByText('Visit the library')).toBeVisible();
    expect(screen.getByText('File your taxes')).toBeVisible();

    await user.click(groupToggle('Explore'));
    expect(groupToggle('Explore')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Visit the library')).toBeNull();

    await user.click(groupToggle('Explore'));
    expect(groupToggle('Explore')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Visit the library')).toBeVisible();
  });

  it('marking done from the row updates the bar straight away, without a reload', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a phone plan'));

    expect(screen.getByText('1 of 7 done')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(tick('Get a phone plan')).toBeChecked();
    // Saved, so it is still done next time the checklist loads.
    await vi.waitFor(async () => {
      const { tasks } = await getChecklist();
      expect(tasks.find((task) => task.id === 2).status).toBe('done');
    });
  });

  it('drops a done task to the bottom of its group, struck through', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a SIN'));

    expect(rowTitles('Do now')).toEqual(['Get a phone plan', 'Apply for MSI', 'Get a SIN']);
    expect(row('Get a SIN')).toHaveClass('task-row--done');
    expect(within(row('Get a SIN')).queryByText('Overdue')).toBeNull();
    expect(within(row('Get a SIN')).getByText('Done')).toBeInTheDocument();
  });

  it('unlocks the tasks that were waiting on it', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a SIN'));

    await vi.waitFor(() =>
      expect(within(row('Open a bank account')).queryByText('(locked)')).toBeNull(),
    );
    expect(screen.queryByText('Finish Get a SIN first')).toBeNull();
  });

  it('unticking puts back the status the task had before', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await updateTaskStatus(1, 'in_progress');
    await openChecklist();
    expect(within(row('Get a SIN')).getByText('In progress')).toBeInTheDocument();

    await user.click(tick('Get a SIN'));
    expect(screen.getByText('1 of 7 done')).toBeInTheDocument();
    await user.click(tick('Get a SIN'));

    expect(screen.getByText('0 of 7 done')).toBeInTheDocument();
    expect(within(row('Get a SIN')).getByText('In progress')).toBeInTheDocument();
    await vi.waitFor(async () => {
      const { tasks } = await getChecklist();
      expect(tasks.find((task) => task.id === 1).status).toBe('in_progress');
    });
  });

  it('lets a locked task be marked done, with a non-blocking warning', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Open a bank account'));

    expect(screen.getByText("Marked as done. You haven't finished Get a SIN yet.")).toBeVisible();
    expect(screen.getByText('1 of 7 done')).toBeInTheDocument();
  });

  it('undoes the change and says so when it cannot be saved', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'updateTaskStatus').mockRejectedValue(new TypeError('Failed to fetch'));
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a phone plan'));

    expect(await screen.findByText("We couldn't save that change. Please try again.")).toBeVisible();
    expect(screen.getByText('0 of 7 done')).toBeInTheDocument();
    expect(tick('Get a phone plan')).not.toBeChecked();
  });

  it('Hide completed hides done tasks and is remembered next time', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await updateTaskStatus(1, 'done');
    await openChecklist();
    expect(screen.getByLabelText('Hide completed')).not.toBeChecked();

    await user.click(screen.getByLabelText('Hide completed'));
    expect(screen.queryByText('Get a SIN')).toBeNull();
    expect(rowTitles('Do now')).toEqual(['Get a phone plan', 'Apply for MSI']);
    // Progress still counts the hidden task.
    expect(screen.getByText('1 of 7 done')).toBeInTheDocument();

    cleanup();
    await openChecklist();
    expect(screen.getByLabelText('Hide completed')).toBeChecked();
    expect(screen.queryByText('Get a SIN')).toBeNull();

    await user.click(screen.getByLabelText('Hide completed'));
    expect(screen.getByText('Get a SIN')).toBeInTheDocument();
  });

  it('shows a friendly line in empty groups, and when everything in one is hidden', async () => {
    const user = userEvent.setup();
    await signInOnboarded([
      libraryTask(1, 'Get a SIN', 'do_now', -3),
      libraryTask(2, 'Visit the library', 'explore', null),
    ]);
    await updateTaskStatus(2, 'done');
    await openChecklist();

    expect(within(group('Do soon')).getByText('Nothing coming up soon.')).toBeInTheDocument();
    expect(groupToggle('Do soon')).toHaveTextContent('Do soon0 tasks');

    await user.click(screen.getByLabelText('Hide completed'));
    expect(within(group('Explore')).getByText('All done here.')).toBeVisible();
  });

  it('shows personal tasks with a Personal tag; they count towards progress', async () => {
    await signInOnboarded();
    addMockPersonalTask(SEEDED_EMAIL, {
      title: 'Buy winter boots',
      due_date: addDays(todayInHalifax(), 14),
    });
    await openChecklist();

    expect(screen.getByText('0 of 8 done')).toBeInTheDocument();
    const boots = within(row('Buy winter boots'));
    expect(boots.getByText('Personal')).toBeInTheDocument();
    expect(boots.queryByText(/ min$| h$/)).toBeNull();
    expect(rowTitles('Do soon')).toContain('Buy winter boots');
    expect(boots.getByRole('link')).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/tasks\/personal\//),
    );
  });

  it('opens the task page when a row is tapped', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    expect(within(row('Get a phone plan')).getByRole('link')).toHaveAttribute('href', '/tasks/2');
    await user.click(screen.getByText('Get a phone plan'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Get a phone plan' }),
    ).toBeInTheDocument();
  });

  it('has an Add a task button and points to Profile for missing tasks', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    const hint = screen.getByText(/Missing a task you expected\?/);
    expect(within(hint).getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');

    await user.click(screen.getByRole('button', { name: 'Add a task' }));
    expect(screen.getByRole('dialog', { name: 'Add a task' })).toBeInTheDocument();
  });

  it('asks a student who has not finished onboarding to answer the questions first', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/checklist');

    await user.click(await screen.findByRole('link', { name: 'Start the questions' }));
    expect(
      await screen.findByRole('heading', { name: 'Which school are you starting at?' }),
    ).toBeInTheDocument();
  });

  it('offers Retry when the checklist cannot load', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    vi.spyOn(checklistApi, 'getChecklist').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp('/checklist');

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your checklist.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('0 of 7 done')).toBeInTheDocument();
  });

  it('is the first screen after signing in', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await logOut();
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), SEEDED_EMAIL);
    await user.type(screen.getByLabelText('Password'), SEEDED_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('0 of 7 done')).toBeInTheDocument();
    expect(group('Do now')).toBeInTheDocument();
  });

  it('is the screen onboarding ends on', async () => {
    const user = userEvent.setup();
    setMockTaskLibrary(LIBRARY);
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await saveOnboardingAnswers(
      {
        school_id: 'DAL',
        program: null,
        arrival_date: addDays(todayInHalifax(), -ARRIVED_DAYS_AGO),
        home_country: 'IN',
      },
      'international',
    );
    renderApp('/onboarding/international');

    await user.click(await screen.findByRole('radio', { name: 'Yes' }));
    await user.click(screen.getByRole('button', { name: 'See my checklist' }));

    expect(await screen.findByText('0 of 7 done')).toBeInTheDocument();
    expect(group('Do now')).toBeInTheDocument();
  });
});

describe('Opening a locked task (#20, wireframe p. 24)', () => {
  const STUDY_PERMIT = libraryTask(8, 'Get study permit ready', 'do_now', null);
  const rowLink = (title) => within(row(title)).getByRole('link');
  const dialog = () => screen.getByRole('alertdialog');

  it('asks first, naming what to finish, instead of opening the task', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(rowLink('Open a bank account'));

    const asked = screen.getByRole('alertdialog', { name: 'Open a bank account is locked' });
    expect(within(asked).getByText('Finish this task first:')).toBeVisible();
    expect(within(asked).getByRole('listitem')).toHaveTextContent('Get a SIN');
    expect(asked).toHaveAccessibleDescription(
      'Finish this task first: Get a SIN It unlocks once it is Done or Applied. ' +
        'You can still open it now and change its status.',
    );
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(screen.getByText(/of \d+ done/)).toBeInTheDocument();
  });

  it('lists every unfinished prerequisite, each a link to its task', async () => {
    const user = userEvent.setup();
    const bank = { ...LIBRARY[2], depends_on: ['task-1', 'task-8'] };
    await signInOnboarded([...LIBRARY.slice(0, 2), bank, ...LIBRARY.slice(3), STUDY_PERMIT]);
    await openChecklist();

    await user.click(rowLink('Open a bank account'));

    expect(within(dialog()).getByText('Finish these tasks first:')).toBeVisible();
    expect(within(dialog()).getByText(/once they are Done or Applied/)).toBeVisible();
    const links = within(dialog()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Get a SIN', '/tasks/1'],
      ['Get study permit ready', '/tasks/8'],
    ]);
  });

  it('opens the task with "Open anyway", locked banner and all', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(rowLink('Open a bank account'));
    await user.click(within(dialog()).getByRole('button', { name: 'Open anyway' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Open a bank account' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('link', { name: 'Get a SIN' })).toHaveAttribute('href', '/tasks/1');
  });

  it('opens the prerequisite when its link is tapped', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(rowLink('Open a bank account'));
    await user.click(within(dialog()).getByRole('link', { name: 'Get a SIN' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Get a SIN' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['Cancel', (user) => user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))],
    ['Escape', (user) => user.keyboard('{Escape}')],
  ])('%s stays on the checklist and puts focus back on the row', async (_, close) => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(rowLink('Open a bank account'));
    await close(user);

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(rowLink('Open a bank account')).toHaveFocus();
    expect(screen.getByText(/of \d+ done/)).toBeInTheDocument();
  });

  it('opens a task that is not locked straight away', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(rowLink('Get a phone plan'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Get a phone plan' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('stops asking as soon as the last prerequisite is done, and asks again after an untick', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a SIN'));
    await vi.waitFor(() =>
      expect(within(row('Open a bank account')).queryByText('(locked)')).toBeNull(),
    );
    await user.click(tick('Get a SIN'));
    await within(row('Open a bank account')).findByText('(locked)');
    await user.click(rowLink('Open a bank account'));

    expect(dialog()).toHaveAccessibleName('Open a bank account is locked');
  });

  it('counts Applied as finished, so the task opens without asking', async () => {
    const user = userEvent.setup();
    const sin = { ...LIBRARY[0], details: { is_application: true } };
    await signInOnboarded([sin, ...LIBRARY.slice(1)]);
    await updateTaskStatus(1, 'applied');
    await openChecklist();

    await user.click(rowLink('Open a bank account'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Open a bank account' }),
    ).toBeInTheDocument();
  });

  it("never asks about a prerequisite the student can't see", async () => {
    const user = userEvent.setup();
    const smuOnly = libraryTask(8, 'SMU card', 'do_now', null, { school_ids: ['SMU'] });
    const bank = { ...LIBRARY[2], depends_on: ['task-8'] };
    await signInOnboarded([...LIBRARY.slice(0, 2), bank, ...LIBRARY.slice(3), smuOnly]);
    await openChecklist();

    expect(within(row('Open a bank account')).queryByText('(locked)')).toBeNull();
    await user.click(rowLink('Open a bank account'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Open a bank account' }),
    ).toBeInTheDocument();
  });

  it('opens a locked task the student already marked done without asking', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await updateTaskStatus(3, 'done');
    await openChecklist();

    await user.click(rowLink('Open a bank account'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Open a bank account' }),
    ).toBeInTheDocument();
  });

  it('leaves Ctrl-click (open in a new tab) to the browser', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    // jsdom can't open a new tab, so stop the browser's own navigation after our handler has run.
    rowLink('Open a bank account').addEventListener('click', (event) => event.preventDefault());
    await user.keyboard('{Control>}');
    await user.click(rowLink('Open a bank account'));
    await user.keyboard('{/Control}');

    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Next-step toast (#61)', () => {
  const toast = () => screen.queryByRole('status', { name: 'Next steps' });

  it('names the finished task and links every task it unlocked', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a SIN'));

    const shown = await screen.findByRole('status', { name: 'Next steps' });
    expect(within(shown).getByText('You finished Get a SIN')).toBeVisible();
    expect(within(shown).getByText('You can now start:')).toBeVisible();
    expect(within(shown).getByRole('link', { name: 'Open a bank account' })).toHaveAttribute(
      'href',
      '/tasks/3',
    );
  });

  it('lists every unlocked task in one toast', async () => {
    const user = userEvent.setup();
    const library = LIBRARY.map((task) =>
      task.id === 7 ? { ...task, depends_on: ['task-1'] } : task,
    );
    await signInOnboarded(library);
    await openChecklist();

    await user.click(tick('Get a SIN'));

    const shown = await screen.findByRole('status', { name: 'Next steps' });
    const links = within(shown).getAllByRole('link').map((link) => link.textContent);
    expect(links).toEqual(['Open a bank account', 'File your taxes']);
    expect(screen.getAllByRole('status', { name: 'Next steps' })).toHaveLength(1);
  });

  it('can be dismissed', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();
    await user.click(tick('Get a SIN'));
    const shown = await screen.findByRole('status', { name: 'Next steps' });

    await user.click(within(shown).getByRole('button', { name: 'Dismiss' }));

    expect(toast()).toBeNull();
  });

  it('does not appear when the task unlocked nothing', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();

    await user.click(tick('Get a phone plan'));

    await vi.waitFor(async () => {
      const { tasks } = await getChecklist();
      expect(tasks.find((task) => task.id === 2).status).toBe('done');
    });
    expect(toast()).toBeNull();
  });

  it('goes away when the task is unticked (undo)', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();
    await user.click(tick('Get a SIN'));
    await screen.findByRole('status', { name: 'Next steps' });

    await user.click(tick('Get a SIN'));

    expect(toast()).toBeNull();
  });

  it('opens an unlocked task from its link', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await openChecklist();
    await user.click(tick('Get a SIN'));
    const shown = await screen.findByRole('status', { name: 'Next steps' });

    await user.click(within(shown).getByRole('link', { name: 'Open a bank account' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Open a bank account' }),
    ).toBeInTheDocument();
  });
});
