import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { getTask } from '../api/mockChecklistApi';
import { getGuide } from '../api/mockGuideApi';
import { addDays, formatShortDate } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

// Headings from the wireframes (pp. 30–35).
const TITLES = {
  about: 'What a SIN is and why you need one',
  permit: 'Do you have your study permit with the work condition?',
  documents: 'Gather your documents',
  office: 'What happens at the office',
  apply: 'Apply with Service Canada',
  submitted: 'Did you submit your application?',
  done: "You're done with the guide",
  paused: 'You need a study permit that lets you work',
};

beforeEach(async () => {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  // Arrived today, so the seeded SIN task (arrival + 7 days) is due in a week.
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
});

const heading = (name) => screen.findByRole('heading', { level: 1, name });
const button = (name) => screen.getByRole('button', { name });

async function openGuide() {
  renderApp('/tasks/1/guide');
  await heading(TITLES.about);
}

async function next(user, title) {
  await user.click(button('Next'));
  await heading(title);
}

/** From step 1, says yes to the study permit and stops on the documents step. */
async function walkToDocuments(user) {
  await next(user, TITLES.permit);
  await user.click(screen.getByRole('radio', { name: 'Yes, I have it' }));
  await next(user, TITLES.documents);
}

describe('SIN guide (#24, wireframes pp. 30–35)', () => {
  it('opens on step 1: what a SIN is, that it is free, the deadline and a source (p. 30)', async () => {
    await openGuide();

    expect(screen.getByText('SIN guide')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByText(/free/)).toBeInTheDocument();
    const due = formatShortDate(addDays(todayInHalifax(), 7), todayInHalifax());
    expect(screen.getByText(`Your deadline is ${due}.`)).toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
    expect(button('Back')).toBeDisabled();
    expect(button('Save and finish later')).toBeEnabled();
  });

  it('goes through all six steps and finishes: SIN Applied, Bank account unlocked (pp. 30–35)', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user);

    // p. 33: the task's own documents; ticks are shared with the task page.
    const checklist = screen.getByRole('group', { name: TITLES.documents });
    expect(
      within(checklist)
        .getAllByRole('checkbox')
        .map((box) => box.labels[0].textContent),
    ).toEqual(['Passport', 'Study permit', 'Proof of address in Canada']);
    await user.click(screen.getByRole('checkbox', { name: 'Passport' }));
    expect(screen.getByRole('checkbox', { name: 'Passport' })).toBeChecked();
    expect((await getTask(1)).ticked_documents).toEqual(['Passport']);

    // Next works with documents still unticked: a reminder, not a gate.
    await next(user, TITLES.office);
    expect(screen.getByText('Service Canada Centre')).toBeInTheDocument();
    expect(screen.getByText('1800 Example Street, Halifax, NS')).toBeInTheDocument();
    expect(screen.getByText(/Hours today/)).toBeInTheDocument();

    await next(user, TITLES.apply);
    expect(screen.getByRole('link', { name: /Open the official page/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(screen.getByText(/never ask for your SIN number/)).toBeInTheDocument();

    await next(user, TITLES.submitted);
    expect(screen.getByText('Step 6 of 6')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    await next(user, TITLES.done);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your SIN task is now marked Applied. Open a bank account and File your taxes are unlocked.',
    );
    expect(
      screen.getByText('When your SIN arrives, come back and mark the task Done.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Open a bank account' })).toHaveAttribute(
      'href',
      '/tasks/5',
    );
    expect(screen.getByRole('link', { name: 'Back to checklist' })).toHaveAttribute(
      'href',
      '/checklist',
    );
    expect((await getTask(1)).status).toBe('applied');
    expect((await getTask(5)).locked).toBe(false);
  });

  it('goes back to the application step on "No, not yet" (p. 34)', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user);
    await next(user, TITLES.office);
    await next(user, TITLES.apply);
    await next(user, TITLES.submitted);

    await user.click(screen.getByRole('radio', { name: 'No, not yet' }));
    await next(user, TITLES.apply);

    expect((await getTask(1)).status).toBe('not_started');
  });

  it('keeps Next off until a question is answered (p. 31)', async () => {
    const user = userEvent.setup();
    await openGuide();
    await next(user, TITLES.permit);

    expect(button('Next')).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Yes, I have it' }));
    expect(button('Next')).toBeEnabled();
  });

  it('pauses with no study permit and never reaches step 5; reopening asks step 2 again (p. 32)', async () => {
    const user = userEvent.setup();
    await openGuide();
    await next(user, TITLES.permit);
    await user.click(screen.getByRole('radio', { name: 'Not yet' }));
    await next(user, TITLES.paused);

    expect(screen.getByText('Paused at step 2')).toBeInTheDocument();
    const office = screen.getByRole('link', { name: 'Contact your international student office' });
    expect(office).toHaveAttribute('href', expect.stringMatching(/^https:\/\//));
    expect(office).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Go to Check your study permit' })).toHaveAttribute(
      'href',
      '/tasks/4',
    );
    expect(screen.getByRole('link', { name: 'Back to the SIN task' })).toHaveAttribute(
      'href',
      '/tasks/1',
    );
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect((await getGuide(1)).progress.status).toBe('paused');
    expect((await getTask(1)).status).toBe('not_started');

    cleanup();
    renderApp('/tasks/1/guide');
    await heading(TITLES.permit);
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
  });

  it('goes back a step with the earlier answer still chosen', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user);

    await user.click(button('Back'));

    await heading(TITLES.permit);
    expect(screen.getByRole('radio', { name: 'Yes, I have it' })).toBeChecked();
  });

  it('Save and finish later returns to the task, now "Continue guide", which reopens the same step', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user);

    await user.click(button('Save and finish later'));
    await screen.findByRole('heading', { name: 'Get a Social Insurance Number (SIN)' });

    await user.click(await screen.findByRole('link', { name: 'Continue guide' }));
    await heading(TITLES.documents);
    expect(screen.getByText('Step 3 of 6')).toBeInTheDocument();
  });

  it('never has a text box, so nobody can type a SIN into it', async () => {
    const user = userEvent.setup();
    await openGuide();
    expect(screen.queryByRole('textbox')).toBeNull();
    await walkToDocuments(user);
    expect(screen.queryByRole('textbox')).toBeNull();
    await next(user, TITLES.office);
    await next(user, TITLES.apply);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says so when the task has no guide', async () => {
    renderApp('/tasks/3/guide');

    expect(await heading("This task doesn't have a guide")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the task' })).toHaveAttribute(
      'href',
      '/tasks/3',
    );
  });
});
