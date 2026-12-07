import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import {
  getChecklist,
  getTaskFeedback,
  reportProblem,
  resetMockChecklist,
  saveTaskFeedback,
  setMockTaskLibrary,
  updateTaskStatus,
} from '../api/mockChecklistApi';
import { hoursToday, upcomingClosures } from '../checklist/places';
import { addDays } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

// Arrived 10 days ago, so a task with offset N is due in N − 10 days.
const ARRIVED_DAYS_AGO = 10;

function libraryTask(id, title, overrides = {}) {
  return {
    id,
    slug: `task-${id}`,
    title,
    short_description: '',
    category: 'settling_in',
    priority_group: 'do_soon',
    estimated_time_minutes: 30,
    is_international_only: false,
    school_ids: [],
    deadline_type: 'none',
    depends_on: [],
    ...overrides,
  };
}

const dueIn = (days) => ({
  deadline_type: 'arrival_relative',
  deadline_days_offset: days + ARRIVED_DAYS_AGO,
});

const SIN = libraryTask(1, 'Get a Social Insurance Number (SIN)', {
  slug: 'sin',
  priority_group: 'do_now',
  short_description: 'You need a SIN to work in Canada and to open most bank accounts.',
  ...dueIn(-3),
  details: {
    full_description: 'Apply in person at a Service Canada Centre.',
    required_documents: ['Passport', 'Study permit'],
    official_links: [{ label: 'Apply for a SIN', url: 'https://example.org/sin' }],
    source_url: 'https://example.org/sin-source',
    last_verified_at: '2026-10-01',
    place: 'service-canada-halifax',
    is_application: true,
    // The seeded SIN has a guide; this one doesn't unless a test says so.
    has_guide: false,
  },
});

const BANK = libraryTask(2, 'Open a bank account', {
  slug: 'bank',
  estimated_time_minutes: 60,
  ...dueIn(20),
  depends_on: ['sin'],
});

const PHONE = libraryTask(3, 'Get a phone plan', { priority_group: 'do_soon', ...dueIn(5) });

const SMU_CARD = libraryTask(4, 'SMU student card', { school_ids: ['SMU'] });

const LIBRARY = [SIN, BANK, PHONE, SMU_CARD];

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

const title = (name) => screen.findByRole('heading', { level: 1, name });
const section = (name) => screen.getByRole('region', { name });

afterEach(() => {
  resetMockChecklist();
});

describe('Task page (#18, wireframe p. 23)', () => {
  it('opens when a task is tapped on the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/checklist');

    await user.click(await screen.findByText('Get a Social Insurance Number (SIN)'));

    expect(await title('Get a Social Insurance Number (SIN)')).toBeInTheDocument();
  });

  it('shows the header: short description, deadline, estimated time and group', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');

    await title('Get a Social Insurance Number (SIN)');
    expect(
      screen.getByText('You need a SIN to work in Canada and to open most bank accounts.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toHaveClass('chip--overdue');
    expect(screen.getByText(/^Was due /)).toHaveClass('task-row__due--overdue');
    expect(screen.getByText('About 30 min')).toBeInTheDocument();
    expect(screen.getByText('Do now')).toBeInTheDocument();
  });

  it('shows the group the task is in on the checklist (due within 7 days → Do now)', async () => {
    await signInOnboarded();
    renderApp('/tasks/3');

    await title('Get a phone plan');
    expect(screen.getByText('Do now')).toBeInTheDocument();
    expect(screen.queryByText('Do soon')).toBeNull();
  });

  it('shows the current status as the chosen option', async () => {
    await signInOnboarded();
    await updateTaskStatus(1, 'in_progress');
    renderApp('/tasks/1');

    await title('Get a Social Insurance Number (SIN)');
    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Not started' })).not.toBeChecked();
  });

  it('shows What to do, the documents to bring and the official links', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    expect(within(section('What to do')).getByText(/Service Canada Centre/)).toBeInTheDocument();
    const documents = within(section('Bring these documents')).getAllByRole('checkbox');
    expect(documents.map((box) => box.closest('label').textContent)).toEqual([
      'Passport',
      'Study permit',
    ]);
    const link = within(section('Official links')).getByRole('link', { name: /Apply for a SIN/ });
    expect(link).toHaveAttribute('href', 'https://example.org/sin');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
  });

  it('says where the information came from and when it was last checked', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    const links = within(section('Official links'));
    expect(links.getByRole('link', { name: /example\.org/ })).toHaveAttribute(
      'href',
      'https://example.org/sin-source',
    );
    expect(links.getByText(/Last checked 1 Oct/)).toBeInTheDocument();
  });

  it("shows Where to go from the task's Place: office, address, phone, today's hours, closures", async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');
    const place = MOCK_PLACES['service-canada-halifax'];
    const today = todayInHalifax();

    const where = within(screen.getByRole('complementary', { name: 'Where to go' }));
    expect(where.getByText('Service Canada Centre')).toBeInTheDocument();
    expect(where.getByText(place.address)).toBeInTheDocument();
    expect(where.getByRole('link', { name: place.phone })).toHaveAttribute(
      'href',
      `tel:${place.phone.replace(/\D/g, '')}`,
    );
    expect(where.getByText(hoursToday(place, today))).toBeInTheDocument();
    for (const closure of upcomingClosures(place, today)) {
      expect(where.getByText(closure.label)).toBeInTheDocument();
    }
  });

  it('leaves out Where to go when the task has no office', async () => {
    await signInOnboarded();
    renderApp('/tasks/3');

    await title('Get a phone plan');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByText('Where to go')).toBeNull();
  });

  it('copes with a task that has no page content yet', async () => {
    await signInOnboarded([libraryTask(5, 'Visit the library', { short_description: 'Free books.' })]);
    renderApp('/tasks/5');

    await title('Visit the library');
    expect(within(section('What to do')).getByText('Free books.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bring these documents' })).toBeNull();
    const links = within(section('Official links'));
    expect(links.getByText('No official links for this task.')).toBeInTheDocument();
    expect(links.getByText('Source: not given yet · Not checked yet')).toBeInTheDocument();
    expect(screen.getByText('No deadline')).toBeInTheDocument();
  });

  it('shows a locked task\'s banner, linking to what to finish first (#20, p. 24)', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/2');
    await title('Open a bank account');

    const banner = screen.getByRole('note');
    expect(banner).toHaveTextContent(
      'You need to finish this first: Get a Social Insurance Number (SIN)',
    );
    await user.click(within(banner).getByRole('link'));

    expect(await title('Get a Social Insurance Number (SIN)')).toBeInTheDocument();
  });

  it('has no banner once the prerequisite is Done or Applied', async () => {
    await signInOnboarded();
    await updateTaskStatus(1, 'applied');
    renderApp('/tasks/2');

    await title('Open a bank account');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('shows Start guided application on a task with a guide, and it opens the guide', async () => {
    const user = userEvent.setup();
    await signInOnboarded([
      { ...SIN, details: { ...SIN.details, has_guide: true } },
      BANK,
      PHONE,
    ]);
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    const start = screen.getByRole('link', { name: 'Start guided application' });
    expect(start).toHaveAttribute('href', '/tasks/1/guide');
    await user.click(start);

    // #24: it leaves the task page for the guide (GuidePage.test.jsx covers the guide itself).
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Get a Social Insurance Number (SIN)' })).toBeNull(),
    );
  });

  it('has no Start guided application on a task without a guide', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');
    // This test SIN has an office but no guide.
    expect(screen.getByRole('complementary', { name: 'Where to go' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Start guided application' })).toBeNull();
    cleanup();

    renderApp('/tasks/3');
    await title('Get a phone plan');
    expect(screen.queryByRole('link', { name: 'Start guided application' })).toBeNull();
  });

  it('shows the button even when the task has no office', async () => {
    await signInOnboarded([libraryTask(6, 'Guided only', { details: { has_guide: true } })]);
    renderApp('/tasks/6');

    await title('Guided only');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByRole('link', { name: 'Start guided application' })).toBeInTheDocument();
  });

  it('goes back to the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));

    expect(await screen.findByText(/of \d+ done/)).toBeInTheDocument();
  });

  it("shows no details for a task meant for another school (#19, p. 25)", async () => {
    await signInOnboarded();
    renderApp('/tasks/4');

    expect(await title("This task isn't on your checklist")).toBeInTheDocument();
    expect(screen.queryByText('SMU student card')).toBeNull();
    expect(screen.getByRole('link', { name: 'Check my profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(screen.getByRole('link', { name: 'Back to checklist' })).toBeInTheDocument();
  });

  it("treats a link that isn't a task number the same way, without asking the server", async () => {
    const spy = vi.spyOn(checklistApi, 'getTask');
    await signInOnboarded();
    renderApp('/tasks/get-a-sin');

    expect(await title("This task isn't on your checklist")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('says the same before onboarding is finished', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/tasks/1');

    expect(await title("This task isn't on your checklist")).toBeInTheDocument();
  });

  it('offers Retry when the task cannot load', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    vi.spyOn(checklistApi, 'getTask').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderApp('/tasks/1');

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this task.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await title('Get a Social Insurance Number (SIN)')).toBeInTheDocument();
  });

  it('keeps the app shell: Emergency icon and bottom navigation', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');
    expect(screen.getByRole('link', { name: 'Emergency contacts' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('works with the seeded library: SIN shows the Service Canada Centre', async () => {
    resetMockChecklist();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await saveOnboardingAnswers(
      {
        school_id: 'DAL',
        program: null,
        arrival_date: todayInHalifax(),
        home_country: 'IN',
        is_international: true,
      },
      'international',
    );
    await completeOnboarding();
    renderApp('/tasks/1');

    expect(await title('Get a Social Insurance Number (SIN)')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Where to go' })).toHaveTextContent(
      'Service Canada Centre',
    );
  });

  it('with the seeded library, only SIN has Start guided application', async () => {
    const user = userEvent.setup();
    resetMockChecklist();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await saveOnboardingAnswers(
      {
        school_id: 'DAL',
        program: null,
        arrival_date: todayInHalifax(),
        home_country: 'IN',
        is_international: true,
      },
      'international',
    );
    await completeOnboarding();
    renderApp('/checklist');
    await screen.findByText(/of \d+ done/);
    const ids = (await getChecklist()).tasks.filter((t) => !t.is_personal).map((t) => t.id);

    const withGuide = [];
    for (const id of ids) {
      if ((await checklistApi.getTask(id)).has_guide) withGuide.push(id);
    }
    expect(withGuide).toEqual([1]);

    await user.click(screen.getByText('Get a Social Insurance Number (SIN)'));
    expect(
      await screen.findByRole('link', { name: 'Start guided application' }),
    ).toBeInTheDocument();
  });
});

describe('Status selector on the task page (#21)', () => {
  const statusGroup = () => screen.getByRole('group', { name: 'Status' });
  const optionNames = () =>
    within(statusGroup())
      .getAllByRole('radio')
      .map((radio) => radio.closest('label').textContent);
  const savedStatus = async (id) =>
    (await getChecklist()).tasks.find((task) => task.id === id && !task.is_personal).status;

  it('offers Not started · In progress · Applied · Done on an application task', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    expect(optionNames()).toEqual(['Not started', 'In progress', 'Applied', 'Done']);
    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
  });

  it('leaves out Applied on a task that is not an application', async () => {
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    expect(optionNames()).toEqual(['Not started', 'In progress', 'Done']);
  });

  it('saves the new status straight away and says so', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(screen.getByRole('radio', { name: 'In progress' }));

    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
    expect(await screen.findByText('Status saved: In progress.')).toBeVisible();
    expect(await savedStatus(3)).toBe('in_progress');
  });

  it('is one labelled group of real radio buttons, so browsers give it arrow-key support', async () => {
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    // (jsdom doesn't simulate arrow keys on radios; real browsers do for a group like this.)
    const radios = within(statusGroup()).getAllByRole('radio');
    expect(statusGroup().tagName).toBe('FIELDSET');
    expect(radios.every((radio) => radio.type === 'radio')).toBe(true);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
  });

  it('marks an application task Applied, which unlocks the tasks waiting on it', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(screen.getByRole('radio', { name: 'Applied' }));
    await screen.findByText('Status saved: Applied.');
    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));

    const bank = (await screen.findByText('Open a bank account')).closest('li');
    expect(within(bank).queryByText('(locked)')).toBeNull();
    const sin = screen.getByText('Get a Social Insurance Number (SIN)').closest('li');
    expect(within(sin).getByText('Applied')).toBeInTheDocument();
  });

  it('shows the new status on the checklist', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(screen.getByRole('radio', { name: 'Done' }));
    await screen.findByText('Status saved: Done.');
    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));

    const phone = (await screen.findByText('Get a phone plan')).closest('li');
    expect(phone).toHaveClass('task-row--done');
    expect(screen.getByText(/^1 of \d+ done$/)).toBeInTheDocument();
  });

  it('keeps the status after logging out and back in', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');
    await user.click(screen.getByRole('radio', { name: 'In progress' }));
    await screen.findByText('Status saved: In progress.');
    cleanup();

    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/tasks/3');

    await title('Get a phone plan');
    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
  });

  it("lets a locked task's status change, with a gentle warning (#20)", async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/2');
    await title('Open a bank account');

    await user.click(screen.getByRole('radio', { name: 'In progress' }));

    expect(
      await screen.findByText(
        "Saved. You haven't finished Get a Social Insurance Number (SIN) yet.",
      ),
    ).toBeVisible();
    expect(await savedStatus(2)).toBe('in_progress');
  });

  it('puts the old status back and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'updateTaskStatus').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(screen.getByRole('radio', { name: 'Done' }));

    expect(await screen.findByText("We couldn't save that. Please try again.")).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
    expect(await savedStatus(3)).toBe('not_started');
  });
});

describe('Mark done with Undo (wireframe p. 23)', () => {
  const markDone = () => screen.getByRole('button', { name: 'Mark done' });
  const undo = () => screen.findByRole('button', { name: 'Undo' });
  const saved = async (id) => (await checklistApi.getTask(id)).status;

  it('marks the task done and shows a short message with Undo', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(markDone());

    expect(await screen.findByText('Marked as done.')).toBeVisible();
    expect(await undo()).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Done' })).toBeChecked();
    expect(await saved(3)).toBe('done');
  });

  it('hides Mark done once the task is done', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(markDone());
    await undo();

    expect(screen.queryByRole('button', { name: 'Mark done' })).toBeNull();
  });

  it('moves keyboard focus to Undo, since Mark done goes away', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(markDone());

    expect(await undo()).toHaveFocus();
  });

  it('Undo puts the status back to what it was', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await updateTaskStatus(3, 'in_progress');
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(markDone());
    await user.click(await undo());

    expect(await screen.findByText('Undone. Status is back to In progress.')).toBeVisible();
    expect(screen.getByRole('radio', { name: 'In progress' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(markDone()).toBeInTheDocument();
    expect(await saved(3)).toBe('in_progress');
  });

  it('says what Mark done unlocked, and Undo locks it again', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(markDone());
    // #61: the unlocked titles are links now, so read the message as a whole.
    const bankLink = await screen.findByRole('link', { name: 'Open a bank account' });
    expect(bankLink.closest('.task-page__status-message')).toHaveTextContent(
      'Marked as done. Unlocked: Open a bank account.',
    );
    expect((await checklistApi.getTask(2)).locked).toBe(false);

    await user.click(await undo());
    expect(
      await screen.findByText(
        'Undone. Status is back to Not started. Locked again: Open a bank account.',
      ),
    ).toBeVisible();
    expect((await checklistApi.getTask(2)).locked).toBe(true);

    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));
    const bank = (await screen.findByText('Open a bank account')).closest('li');
    expect(within(bank).getByText('(locked)')).toBeInTheDocument();
  });

  it('links each task Mark done unlocked, and the link opens it (#61)', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(markDone());
    const bankLink = await screen.findByRole('link', { name: 'Open a bank account' });
    expect(bankLink).toHaveAttribute('href', '/tasks/2');

    await user.click(bankLink);
    expect(await title('Open a bank account')).toBeInTheDocument();
  });

  it("doesn't re-lock anything when the task was already Applied", async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await updateTaskStatus(1, 'applied');
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(markDone());
    expect(await screen.findByText('Marked as done.', { exact: false })).toBeVisible();
    await user.click(await undo());

    expect(await screen.findByText('Undone. Status is back to Applied.')).toBeVisible();
    expect(await saved(1)).toBe('applied');
    expect((await checklistApi.getTask(2)).locked).toBe(false);
  });

  it("marks a locked task done with the gentle warning (#20), still with Undo", async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/2');
    await title('Open a bank account');

    await user.click(markDone());

    expect(
      await screen.findByText(
        "Marked as done. You haven't finished Get a Social Insurance Number (SIN) yet.",
        { exact: false },
      ),
    ).toBeVisible();
    expect(await undo()).toBeInTheDocument();
    expect(await saved(2)).toBe('done');
  });

  it('offers no Undo when Done is picked in the status selector', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(screen.getByRole('radio', { name: 'Done' }));

    expect(await screen.findByText('Status saved: Done.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('puts the old status back, with no Undo, when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'updateTaskStatus').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await user.click(markDone());

    expect(await screen.findByText("We couldn't save that. Please try again.")).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await saved(3)).toBe('not_started');
  });

  it('keeps it done when Undo fails, and says so', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');
    await user.click(markDone());
    const undoButton = await undo();

    vi.spyOn(checklistApi, 'updateTaskStatus').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(undoButton);

    expect(await screen.findByText("We couldn't save that. Please try again.")).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Done' })).toBeChecked();
    expect(await saved(3)).toBe('done');
  });
});

describe('Ticking off documents (#18)', () => {
  const box = (name) => screen.getByRole('checkbox', { name });
  const savedTicks = async (id) => (await checklistApi.getTask(id)).ticked_documents;

  it('starts with every document unticked', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    expect(box('Passport')).not.toBeChecked();
    expect(box('Study permit')).not.toBeChecked();
  });

  it('ticks and unticks a document, and saves it for the student', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(box('Passport'));
    await user.click(box('Study permit'));
    expect(box('Passport')).toBeChecked();
    await waitFor(async () => expect(await savedTicks(1)).toEqual(['Passport', 'Study permit']));

    await user.click(box('Passport'));
    expect(box('Passport')).not.toBeChecked();
    await waitFor(async () => expect(await savedTicks(1)).toEqual(['Study permit']));
  });

  it('can be ticked by tapping the document name', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(screen.getByText('Study permit'));

    expect(box('Study permit')).toBeChecked();
  });

  it('keeps the ticks after leaving the page, and after logging out and back in', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');
    await user.click(box('Study permit'));
    await waitFor(async () => expect(await savedTicks(1)).toEqual(['Study permit']));

    await user.click(screen.getByRole('link', { name: 'Back to checklist' }));
    await user.click(await screen.findByText('Get a Social Insurance Number (SIN)'));
    await title('Get a Social Insurance Number (SIN)');
    expect(box('Study permit')).toBeChecked();
    cleanup();

    await logOut();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');
    expect(box('Study permit')).toBeChecked();
    expect(box('Passport')).not.toBeChecked();
  });

  it("doesn't change the task's status", async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(box('Passport'));
    await user.click(box('Study permit'));

    expect(screen.getByRole('radio', { name: 'Not started' })).toBeChecked();
    await waitFor(async () => expect(await savedTicks(1)).toHaveLength(2));
    expect((await checklistApi.getTask(1)).status).toBe('not_started');
  });

  it('unticks the box again and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'setDocumentTick').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    await user.click(box('Passport'));

    expect(await screen.findByText("We couldn't save that tick. Please try again.")).toBeVisible();
    expect(box('Passport')).not.toBeChecked();
    expect(await savedTicks(1)).toEqual([]);

    // Trying again works and clears the message.
    await user.click(box('Passport'));
    expect(box('Passport')).toBeChecked();
    expect(screen.queryByText("We couldn't save that tick. Please try again.")).toBeNull();
    await waitFor(async () => expect(await savedTicks(1)).toEqual(['Passport']));
  });
});

describe('Task page when signed out', () => {
  it('sends the visitor to sign in', async () => {
    renderApp('/tasks/1');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('Was this helpful? (#59)', () => {
  const THANKS = 'Thanks — we review feedback every week.';
  const feedback = () => screen.getByRole('region', { name: 'Was this helpful?' });
  const thumb = (name) => within(feedback()).getByRole('button', { name });
  const commentBox = () => within(feedback()).queryByRole('textbox', { name: /Comment/ });

  async function openPhoneTask() {
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');
    // The earlier answer loads after the task.
    await waitFor(() => expect(thumb('Yes')).toBeEnabled());
  }

  it('is the last section of the page, with neither thumb chosen and no comment box', async () => {
    await openPhoneTask();

    const sections = screen.getAllByRole('region');
    expect(sections.at(-1)).toBe(feedback());
    expect(thumb('Yes')).toHaveAttribute('aria-pressed', 'false');
    expect(thumb('No')).toHaveAttribute('aria-pressed', 'false');
    expect(commentBox()).toBeNull();
  });

  it('saves a thumb straight away and thanks the student', async () => {
    const user = userEvent.setup();
    await openPhoneTask();

    await user.click(thumb('Yes'));

    expect(thumb('Yes')).toHaveAttribute('aria-pressed', 'true');
    expect(await within(feedback()).findByText(THANKS)).toBeVisible();
    expect(await getTaskFeedback(3)).toEqual({ is_helpful: true, comment: null });
  });

  it('offers an optional comment only after choosing, and saves it with the thumb', async () => {
    const user = userEvent.setup();
    await openPhoneTask();

    await user.click(thumb('No'));
    await user.type(commentBox(), 'The store hours are wrong');
    await user.click(within(feedback()).getByRole('button', { name: 'Send comment' }));

    expect(await within(feedback()).findByText(THANKS)).toBeVisible();
    expect(await getTaskFeedback(3)).toEqual({
      is_helpful: false,
      comment: 'The store hours are wrong',
    });
  });

  it('shows the earlier choice and comment on return', async () => {
    await signInOnboarded();
    await saveTaskFeedback(3, { is_helpful: false, comment: 'Missing the address' });
    renderApp('/tasks/3');
    await title('Get a phone plan');

    await waitFor(() => expect(thumb('No')).toHaveAttribute('aria-pressed', 'true'));
    expect(thumb('Yes')).toHaveAttribute('aria-pressed', 'false');
    expect(commentBox()).toHaveValue('Missing the address');
    expect(within(feedback()).queryByText(THANKS)).toBeNull();
  });

  it('changing the thumb replaces the old answer and keeps the saved comment', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    await saveTaskFeedback(3, { is_helpful: false, comment: 'Missing the address' });
    renderApp('/tasks/3');
    await title('Get a phone plan');
    await waitFor(() => expect(thumb('No')).toHaveAttribute('aria-pressed', 'true'));

    await user.click(thumb('Yes'));

    expect(await within(feedback()).findByText(THANKS)).toBeVisible();
    expect(thumb('No')).toHaveAttribute('aria-pressed', 'false');
    expect(await getTaskFeedback(3)).toEqual({ is_helpful: true, comment: 'Missing the address' });
  });

  it('stops the comment at 500 characters and counts them', async () => {
    const user = userEvent.setup();
    await openPhoneTask();
    await user.click(thumb('Yes'));

    await user.click(commentBox());
    await user.paste('a'.repeat(501));

    expect(commentBox()).toHaveValue('a'.repeat(500));
    expect(within(feedback()).getByText('500/500')).toBeInTheDocument();
  });

  it('never sends a comment holding a SIN', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(checklistApi, 'saveTaskFeedback');
    await openPhoneTask();
    await user.click(thumb('Yes'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    await user.type(commentBox(), 'My SIN is 123 456 789');
    await user.click(within(feedback()).getByRole('button', { name: 'Send comment' }));

    expect(
      within(feedback()).getByText("Please don't include your SIN (Social Insurance Number)."),
    ).toBeVisible();
    expect(save).toHaveBeenCalledTimes(1);
    expect((await getTaskFeedback(3)).comment).toBeNull();
  });

  it('puts the thumb back and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'saveTaskFeedback').mockRejectedValue(new TypeError('Failed to fetch'));
    await openPhoneTask();

    await user.click(thumb('Yes'));

    expect(
      await within(feedback()).findByText("We couldn't save that. Please try again."),
    ).toBeVisible();
    expect(thumb('Yes')).toHaveAttribute('aria-pressed', 'false');
    expect(within(feedback()).queryByText(THANKS)).toBeNull();
  });
});

describe('Report a problem (#111)', () => {
  const THANKS = "Thanks, we'll look into it.";
  const form = () => screen.getByRole('form', { name: 'Report a problem' });
  const openButton = () => screen.queryByRole('button', { name: 'Report a problem' });
  const send = () => within(form()).getByRole('button', { name: 'Send report' });
  const commentBox = () => within(form()).getByRole('textbox', { name: /Comment/ });

  async function openReport(user) {
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');
    await user.click(openButton());
  }

  it('is a closed link after Was this helpful?, at the very end of the page', async () => {
    await signInOnboarded();
    renderApp('/tasks/3');
    await title('Get a phone plan');

    // The feedback thumbs come before it, and nothing on the page comes after it.
    const feedback = screen.getByRole('region', { name: 'Was this helpful?' });
    const buttons = screen.getAllByRole('button');
    expect(buttons.at(-1)).toBe(openButton());
    expect(buttons.indexOf(within(feedback).getByRole('button', { name: 'No' }))).toBe(
      buttons.length - 2,
    );
    expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
  });

  it('offers the five reasons, none chosen', async () => {
    const user = userEvent.setup();
    await openReport(user);

    const reasons = within(form()).getAllByRole('radio');
    expect(reasons.map((radio) => radio.labels[0].textContent)).toEqual([
      'Wrong information',
      'Scam',
      'Spam',
      'Harassment',
      'Other',
    ]);
    expect(reasons.every((radio) => !radio.checked)).toBe(true);
  });

  it('sends the report and confirms it', async () => {
    const user = userEvent.setup();
    const report = vi.spyOn(checklistApi, 'reportProblem');
    await openReport(user);

    await user.click(within(form()).getByRole('radio', { name: 'Wrong information' }));
    await user.type(commentBox(), 'The store closed');
    await user.click(send());

    expect(await screen.findByText(THANKS)).toBeVisible();
    expect(report).toHaveBeenCalledWith(3, {
      reason: 'wrong_information',
      comment: 'The store closed',
    });
    expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
  });

  it('needs a reason before sending', async () => {
    const user = userEvent.setup();
    const report = vi.spyOn(checklistApi, 'reportProblem');
    await openReport(user);

    await user.click(send());

    expect(within(form()).getByText('Choose a reason.')).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });

  it('needs a comment when the reason is Other', async () => {
    const user = userEvent.setup();
    const report = vi.spyOn(checklistApi, 'reportProblem');
    await openReport(user);

    await user.click(within(form()).getByRole('radio', { name: 'Other' }));
    await user.type(commentBox(), '   ');
    await user.click(send());

    expect(within(form()).getByText("Tell us what's wrong when the reason is Other.")).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });

  it('stops the comment at 1000 characters and counts them', async () => {
    const user = userEvent.setup();
    await openReport(user);

    await user.click(commentBox());
    await user.paste('a'.repeat(1001));

    expect(commentBox()).toHaveValue('a'.repeat(1000));
    expect(within(form()).getByText('1000/1000')).toBeInTheDocument();
  });

  it('never sends a comment holding a SIN', async () => {
    const user = userEvent.setup();
    const report = vi.spyOn(checklistApi, 'reportProblem');
    await openReport(user);

    await user.click(within(form()).getByRole('radio', { name: 'Other' }));
    await user.type(commentBox(), 'My SIN is 123 456 789');
    await user.click(send());

    expect(
      within(form()).getByText("Please don't include your SIN (Social Insurance Number)."),
    ).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });

  it('reporting again updates the first report', async () => {
    const user = userEvent.setup();
    await signInOnboarded();
    const first = await reportProblem(3, { reason: 'spam' });
    renderApp('/tasks/3');
    await title('Get a phone plan');
    await user.click(openButton());

    await user.click(within(form()).getByRole('radio', { name: 'Scam' }));
    await user.click(send());

    await screen.findByText(THANKS);
    expect(await reportProblem(3, { reason: 'scam' })).toMatchObject({ id: first.id });
  });

  it('keeps the form and says so when sending fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'reportProblem').mockRejectedValue(new TypeError('Failed to fetch'));
    await openReport(user);

    await user.click(within(form()).getByRole('radio', { name: 'Spam' }));
    await user.click(send());

    expect(
      await within(form()).findByText("We couldn't send that. Please try again."),
    ).toBeVisible();
    expect(screen.queryByText(THANKS)).toBeNull();
  });

  it('Cancel closes the form without sending', async () => {
    const user = userEvent.setup();
    const report = vi.spyOn(checklistApi, 'reportProblem');
    await openReport(user);

    await user.click(within(form()).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
    expect(openButton()).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });
});
