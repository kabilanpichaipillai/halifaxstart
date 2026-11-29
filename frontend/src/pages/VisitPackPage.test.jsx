import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checklistApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import { saveAddress } from '../api/mockAddressApi';
import { getTask, resetMockChecklist, setMockTaskLibrary } from '../api/mockChecklistApi';
import { dayHours, dayHoursText } from '../checklist/visit';
import { addDays } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

// #55 "Prepare my visit": the printable visit pack for a task's office.
const OFFICE = MOCK_PLACES['service-canada-halifax'];

function libraryTask(id, title, details = {}) {
  return {
    id,
    slug: `task-${id}`,
    title,
    short_description: '',
    category: 'settling_in',
    priority_group: 'do_now',
    estimated_time_minutes: 30,
    is_international_only: false,
    school_ids: [],
    deadline_type: 'none',
    depends_on: [],
    details,
  };
}

const SIN = libraryTask(1, 'Get a Social Insurance Number (SIN)', {
  required_documents: ['Passport', 'Study permit'],
  source_url: 'https://example.org/sin-source',
  place: 'service-canada-halifax',
});
const PHONE = libraryTask(2, 'Get a phone plan');

async function signIn(schoolId = 'DAL') {
  setMockTaskLibrary([SIN, PHONE]);
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: schoolId,
      program: null,
      arrival_date: addDays(todayInHalifax(), -5),
      home_country: 'IN',
      is_international: true,
    },
    'international',
  );
  await completeOnboarding();
}

async function openPack(schoolId) {
  await signIn(schoolId);
  renderApp('/tasks/1/visit');
  await screen.findByRole('heading', { level: 1, name: 'Prepare my visit' });
}

const region = (name) => screen.getByRole('region', { name });

afterEach(() => {
  resetMockChecklist();
});

describe('Prepare my visit (#55)', () => {
  it('opens from the task page when the task has an office', async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp('/tasks/1');
    await screen.findByRole('heading', { level: 1, name: SIN.title });

    await user.click(screen.getByRole('link', { name: 'Prepare my visit' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Prepare my visit' }),
    ).toBeVisible();
    expect(screen.getByText(SIN.title)).toBeVisible();
  });

  it('is not offered on a task without an office', async () => {
    await signIn();
    renderApp('/tasks/2');
    await screen.findByRole('heading', { level: 1, name: PHONE.title });

    expect(screen.queryByRole('link', { name: 'Prepare my visit' })).toBeNull();
  });

  it('lists the documents to bring, with the ticks from the task page', async () => {
    await signIn();
    await checklistApi.setDocumentTick(1, 'Passport', true);
    renderApp('/tasks/1/visit');
    await screen.findByRole('heading', { level: 1, name: 'Prepare my visit' });

    const bring = within(region('What to bring'));
    expect(bring.getByRole('checkbox', { name: 'Passport' })).toBeChecked();
    expect(bring.getByRole('checkbox', { name: 'Study permit' })).not.toBeChecked();
  });

  it('a tick here shows on the task page too', async () => {
    const user = userEvent.setup();
    await openPack();

    await user.click(within(region('What to bring')).getByRole('checkbox', { name: 'Study permit' }));

    await waitFor(async () =>
      expect((await getTask(1)).ticked_documents).toContain('Study permit'),
    );
  });

  it('puts the tick back and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(checklistApi, 'setDocumentTick').mockRejectedValue(new TypeError('Failed to fetch'));
    await openPack();
    const box = within(region('What to bring')).getByRole('checkbox', { name: 'Passport' });

    await user.click(box);

    expect(await screen.findByText("We couldn't save that tick. Please try again.")).toBeVisible();
    expect(box).not.toBeChecked();
  });

  it('shows the office: address, tap-to-dial phone and bus directions from campus', async () => {
    await openPack('DAL');

    const where = within(region('Where to go'));
    expect(where.getByText(OFFICE.name)).toBeVisible();
    expect(where.getByText(OFFICE.address)).toBeVisible();
    expect(where.getByRole('link', { name: OFFICE.phone })).toHaveAttribute(
      'href',
      `tel:${OFFICE.phone.replace(/\D/g, '')}`,
    );
    const directions = new URL(where.getByRole('link', { name: /Get directions/ }).href);
    expect(directions.searchParams.get('origin')).toBe('Dalhousie University, Halifax');
    expect(directions.searchParams.get('destination')).toBe(OFFICE.address);
    expect(directions.searchParams.get('travelmode')).toBe('transit');
    expect(where.getByText('Directions start from Dalhousie University, Halifax.')).toBeVisible();
  });

  it('with a saved address (#15), directions start from it', async () => {
    await signIn('DAL');
    await saveAddress('1234 Barrington Street, Halifax, NS B3J 1Y9');
    renderApp('/tasks/1/visit');
    await screen.findByRole('heading', { level: 1, name: 'Prepare my visit' });

    const where = within(region('Where to go'));
    const directions = new URL(where.getByRole('link', { name: /Get directions/ }).href);
    expect(directions.searchParams.get('origin')).toBe('1234 Barrington Street, Halifax, NS B3J 1Y9');
    expect(where.getByText('Directions start from your saved address.')).toBeVisible();
  });

  it('without a campus, directions start where the student is', async () => {
    await openPack('OTHER');

    const where = within(region('Where to go'));
    const directions = new URL(where.getByRole('link', { name: /Get directions/ }).href);
    expect(directions.searchParams.has('origin')).toBe(false);
    expect(where.queryByText(/Directions start from/)).toBeNull();
  });

  it("shows today's and tomorrow's hours in Halifax time, holidays applied", async () => {
    await openPack();
    const today = todayInHalifax();

    const hours = within(region('Opening hours'));
    // At the weekend today and tomorrow are both closed, so the same text can appear twice.
    expect(hours.getAllByText(dayHoursText(dayHours(OFFICE, today))).length).toBeGreaterThan(0);
    expect(hours.getByText('Today')).toBeVisible();
    expect(hours.getByText('Tomorrow')).toBeVisible();
    expect(
      hours.getAllByText(dayHoursText(dayHours(OFFICE, addDays(today, 1)))).length,
    ).toBeGreaterThan(0);
  });

  it('links the official page', async () => {
    await openPack();

    expect(screen.getByRole('link', { name: /Official page/ })).toHaveAttribute(
      'href',
      'https://example.org/sin-source',
    );
  });

  it('prints or saves as PDF with the browser', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await openPack();

    await user.click(screen.getByRole('button', { name: 'Print or save as PDF' }));

    expect(print).toHaveBeenCalledTimes(1);
  });

  it('says so for a task with no office to visit', async () => {
    await signIn();
    renderApp('/tasks/2/visit');

    expect(await screen.findByRole('heading', { level: 1, name: 'No visit to prepare' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Back to the task/ })).toHaveAttribute('href', '/tasks/2');
  });
});
