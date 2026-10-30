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

const TITLES = {
  about: 'What a SIN is and why you need one',
  permit: 'Do you have your study permit with the work condition?',
  method: 'Apply online or in person?',
  documents: 'Gather your documents',
  online: 'Apply online with Service Canada',
  inPerson: 'Apply in person at Service Canada',
  done: "You're done with the guide",
  paused: 'Contact your international student office',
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

/** Answers the two questions and stops on the documents step. */
async function walkToDocuments(user, method) {
  await user.click(button('Next'));
  await heading(TITLES.permit);
  await user.click(screen.getByRole('radio', { name: /Yes/ }));
  await user.click(button('Next'));
  await heading(TITLES.method);
  await user.click(screen.getByRole('radio', { name: method }));
  await user.click(button('Next'));
  await heading(TITLES.documents);
}

describe('SIN guide (#24)', () => {
  it('opens on step 1 with what a SIN is, that it is free, the deadline and a source', async () => {
    await openGuide();

    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByText(/free/)).toBeInTheDocument();
    const due = formatShortDate(addDays(todayInHalifax(), 7), todayInHalifax());
    expect(screen.getByText(`Your deadline is ${due}.`)).toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
    expect(button('Back')).toBeDisabled();
  });

  it('completes the online path: documents incl. digital copies, the official link, then Applied', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, /Online/);

    const checklist = screen.getByRole('group', { name: TITLES.documents });
    expect(
      within(checklist)
        .getAllByRole('checkbox')
        .map((box) => box.labels[0].textContent),
    ).toEqual([
      'Study permit',
      'Passport',
      'Proof of enrolment',
      'Digital copies of each, under 5 MB each',
    ]);
    await user.click(screen.getByRole('checkbox', { name: 'Passport' }));
    expect(screen.getByRole('checkbox', { name: 'Passport' })).toBeChecked();

    await user.click(button('Next'));
    await heading(TITLES.online);
    const official = screen.getByRole('link', { name: /Open the official application/ });
    expect(official).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/never ask for your SIN number/)).toBeInTheDocument();

    await user.click(button("I've applied"));

    await heading(TITLES.done);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your SIN task is now marked Applied. Open a bank account and File your taxes are unlocked.',
    );
    expect(screen.getByText(/You'll get a confirmation letter/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Open a bank account' })).toHaveAttribute(
      'href',
      '/tasks/5',
    );
    expect((await getTask(1)).status).toBe('applied');
    expect((await getTask(5)).locked).toBe(false);
  });

  it('completes the in-person path with the Service Canada office instead of a link', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, /In person/);

    expect(screen.queryByRole('checkbox', { name: /Digital copies/ })).toBeNull();
    await user.click(button('Next'));
    await heading(TITLES.inPerson);
    expect(screen.getByText('Service Canada Centre')).toBeInTheDocument();
    expect(screen.getByText('1800 Example Street, Halifax, NS')).toBeInTheDocument();
    expect(screen.getByText(/Hours today/)).toBeInTheDocument();

    await user.click(button("I've applied"));

    await heading(TITLES.done);
    expect((await getTask(1)).status).toBe('applied');
  });

  it('keeps Next off until a question is answered', async () => {
    const user = userEvent.setup();
    await openGuide();
    await user.click(button('Next'));
    await heading(TITLES.permit);

    expect(button('Next')).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /Yes/ }));
    expect(button('Next')).toBeEnabled();
  });

  it('pauses with no study permit: points to the international office and never reaches step 5', async () => {
    const user = userEvent.setup();
    await openGuide();
    await user.click(button('Next'));
    await heading(TITLES.permit);
    await user.click(screen.getByRole('radio', { name: 'Not yet' }));
    await user.click(button('Next'));

    await heading(TITLES.paused);
    expect(screen.getByText('Paused at step 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /international student office/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect((await getGuide(1)).progress.status).toBe('paused');
    expect((await getTask(1)).status).toBe('not_started');

    await user.click(button('Change my answer'));
    await heading(TITLES.permit);
  });

  it('goes back a step with the earlier answer still chosen', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, /Online/);

    await user.click(button('Back'));

    await heading(TITLES.method);
    expect(screen.getByRole('radio', { name: /Online/ })).toBeChecked();
  });

  it('Save and finish later goes back to the task, and the guide reopens on the same step', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, /Online/);

    await user.click(button('Save and finish later'));
    await screen.findByRole('heading', { name: 'Get a Social Insurance Number (SIN)' });

    cleanup();
    renderApp('/tasks/1/guide');
    await heading(TITLES.documents);
    expect(screen.getByText('Step 4 of 6')).toBeInTheDocument();
  });

  it('never has a text box, so nobody can type a SIN into it', async () => {
    const user = userEvent.setup();
    await openGuide();
    expect(screen.queryByRole('textbox')).toBeNull();
    await walkToDocuments(user, /Online/);
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.click(button('Next'));
    await heading(TITLES.online);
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
