import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import {
  resetMockChecklist,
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

  it('shows the current status as text', async () => {
    await signInOnboarded();
    await updateTaskStatus(1, 'in_progress');
    renderApp('/tasks/1');

    await title('Get a Social Insurance Number (SIN)');
    expect(screen.getByText('Status:')).toBeInTheDocument();
    expect(screen.getByText('In progress')).toBeInTheDocument();
  });

  it('shows What to do, the documents to bring and the official links', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    expect(within(section('What to do')).getByText(/Service Canada Centre/)).toBeInTheDocument();
    const documents = within(section('Bring these documents')).getAllByRole('listitem');
    expect(documents.map((item) => item.textContent)).toEqual(['Passport', 'Study permit']);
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

  it('only displays for now: no status buttons, Mark done or document tick boxes', async () => {
    await signInOnboarded();
    renderApp('/tasks/1');
    await title('Get a Social Insurance Number (SIN)');

    expect(screen.queryByRole('button', { name: /Mark done|Not started|In progress|Applied/ }))
      .toBeNull();
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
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
});

describe('Task page when signed out', () => {
  it('sends the visitor to sign in', async () => {
    renderApp('/tasks/1');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
