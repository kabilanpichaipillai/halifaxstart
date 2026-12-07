import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from '../api/mockOnboardingApi';
import { getTask } from '../api/mockChecklistApi';
import { installFakeGuideBackend } from '../test/fakeGuideBackend';
import { addDays, formatShortDate } from '../checklist/rules';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

// Headings from the wireframes (pp. 30–35) and the client's six steps (#24).
const TITLES = {
  about: 'What a SIN is and why you need one',
  permit: 'Do you have your study permit with the work condition?',
  method: 'How do you want to apply?',
  documents: 'Gather your documents',
  applyOnline: 'Apply online with Service Canada',
  applyInPerson: 'Visit a Service Canada office',
  confirm: 'Confirm you’ve applied',
  done: "You're done with the guide",
  paused: 'You need a study permit that lets you work',
};

const ONLINE = 'Online';
const IN_PERSON = 'In person at a Service Canada office';
// The SIN task's documents in the mock checklist; the guide ticks the same ones either way.
const SIN_DOCUMENTS = ['Passport', 'Study permit', 'Proof of address in Canada'];
const DIGITAL_COPIES = /digital copy of each document to upload, under 5 MB each/;

let backend;

beforeEach(async () => {
  backend = installFakeGuideBackend();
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

async function choose(user, name) {
  await user.click(screen.getByRole('radio', { name }));
}

/** From step 1, says yes to the study permit, picks a method and stops on the documents step. */
async function walkToDocuments(user, method = ONLINE) {
  await next(user, TITLES.permit);
  await choose(user, 'Yes, I have it');
  await next(user, TITLES.method);
  await choose(user, method);
  await next(user, TITLES.documents);
}

const documentNames = () =>
  within(screen.getByRole('group', { name: TITLES.documents }))
    .getAllByRole('checkbox')
    .map((box) => box.labels[0].textContent);

describe('SIN guide (#24, wireframes pp. 30–35)', () => {
  it('opens on step 1: what a SIN is, that it is free, the deadline and a source (p. 30)', async () => {
    await openGuide();

    expect(screen.getByText('SIN guide')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByText(/free/)).toBeInTheDocument();
    const due = formatShortDate(addDays(todayInHalifax(), 7), todayInHalifax());
    expect(screen.getByText(`Your deadline is ${due}.`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Service Canada' })).toBeInTheDocument();
    // The source's last-checked date stays in the guide's data but is hidden on these pages.
    expect(screen.queryByText(/Last checked/)).not.toBeInTheDocument();
    expect(button('Back')).toBeDisabled();
    expect(button('Save and finish later')).toBeEnabled();
  });

  it('goes through all six steps online and finishes: SIN Applied, Bank account unlocked', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, ONLINE);

    // Step 4: the task's own documents (ticks shared with the task page), with digital copies.
    expect(screen.getByText('Step 4 of 6')).toBeInTheDocument();
    expect(documentNames()).toEqual(SIN_DOCUMENTS);
    expect(screen.getByText(DIGITAL_COPIES)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Passport' }));
    expect(screen.getByRole('checkbox', { name: 'Passport' })).toBeChecked();
    expect((await getTask(1)).ticked_documents).toEqual(['Passport']);

    // Next works with documents still unticked: a reminder, not a gate.
    await next(user, TITLES.applyOnline);
    expect(screen.getByRole('link', { name: /Open the official page/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(screen.queryByText('Service Canada Centre')).toBeNull();
    expect(screen.getByText(/never ask for your SIN number/)).toBeInTheDocument();

    // Step 6 is a confirmation screen; opening or getting this far never changes the status.
    await next(user, TITLES.confirm);
    expect(screen.getByText('Step 6 of 6')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect((await getTask(1)).status).toBe('not_started');
    await user.click(button('Finish guide'));
    await heading(TITLES.done);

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

  it('in person: originals only, and step 5 is the Service Canada office', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, IN_PERSON);

    expect(documentNames()).toEqual(SIN_DOCUMENTS);
    expect(screen.getByText(/Bring the originals/)).toBeInTheDocument();
    expect(screen.queryByText(DIGITAL_COPIES)).toBeNull();

    await next(user, TITLES.applyInPerson);
    expect(screen.getByText('Service Canada Centre')).toBeInTheDocument();
    expect(screen.getByText('1800 Example Street, Halifax, NS')).toBeInTheDocument();
    expect(screen.getByText(/Hours today/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open the official page/ })).toBeNull();

    await next(user, TITLES.confirm);
    await user.click(button('Finish guide'));
    await heading(TITLES.done);
    expect((await getTask(1)).status).toBe('applied');
  });

  it('switching from online to in person updates steps 4 and 5 and keeps the permit answer', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, ONLINE);
    await next(user, TITLES.applyOnline);

    await user.click(button('Back'));
    await heading(TITLES.documents);
    await user.click(button('Back'));
    await heading(TITLES.method);
    expect(screen.getByRole('radio', { name: ONLINE })).toBeChecked();
    await choose(user, IN_PERSON);
    await next(user, TITLES.documents);

    expect(screen.queryByText(DIGITAL_COPIES)).toBeNull();
    await next(user, TITLES.applyInPerson);
    expect(backend.progress().answers).toEqual({
      'study-permit': 'yes',
      method: 'in_person',
    });
  });

  it.each([
    ['the study permit', [], TITLES.permit, 'Yes, I have it'],
    ['the method', ['Yes, I have it'], TITLES.method, ONLINE],
  ])('keeps Next off until %s is answered', async (_case, before, title, answer) => {
    const user = userEvent.setup();
    await openGuide();
    await next(user, TITLES.permit);
    for (const earlier of before) {
      await choose(user, earlier);
      await next(user, title);
    }

    expect(button('Next')).toBeDisabled();
    await choose(user, answer);
    expect(button('Next')).toBeEnabled();
  });

  it('pauses with no study permit and never reaches step 5; reopening asks step 2 again (p. 32)', async () => {
    const user = userEvent.setup();
    await openGuide();
    await next(user, TITLES.permit);
    await user.click(screen.getByRole('radio', { name: 'Not yet' }));
    await next(user, TITLES.paused);

    expect(screen.getByText('Paused at step 2')).toBeInTheDocument();
    const conditions = screen.getByRole('link', { name: 'Check your study permit conditions' });
    expect(conditions).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.canada\.ca\//));
    expect(conditions).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Go to Check your study permit' })).toHaveAttribute(
      'href',
      '/tasks/4',
    );
    expect(screen.getByRole('link', { name: 'Back to the SIN task' })).toHaveAttribute(
      'href',
      '/tasks/1',
    );
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(backend.progress().status).toBe('paused');
    expect((await getTask(1)).status).toBe('not_started');

    cleanup();
    renderApp('/tasks/1/guide');
    await heading(TITLES.permit);
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
  });

  it('Save and finish later returns to the task; "Continue guide" reopens the same step with the earlier answers', async () => {
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user, IN_PERSON);

    await user.click(button('Save and finish later'));
    await screen.findByRole('heading', { name: 'Get a Social Insurance Number (SIN)' });
    expect((await getTask(1)).status).toBe('not_started');

    await user.click(await screen.findByRole('link', { name: 'Continue guide' }));
    await heading(TITLES.documents);
    expect(screen.getByText('Step 4 of 6')).toBeInTheDocument();
    expect(screen.queryByText(DIGITAL_COPIES)).toBeNull();
  });

  it('never has a text box, so nobody can type a SIN into it', async () => {
    const user = userEvent.setup();
    await openGuide();
    expect(screen.queryByRole('textbox')).toBeNull();
    await walkToDocuments(user);
    expect(screen.queryByRole('textbox')).toBeNull();
    await next(user, TITLES.applyOnline);
    await next(user, TITLES.confirm);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('a checklist step that requires every tick keeps Next off until all are ticked (#23)', async () => {
    installFakeGuideBackend({ documents: { requireAll: true } });
    const user = userEvent.setup();
    await openGuide();
    await walkToDocuments(user);

    for (const name of SIN_DOCUMENTS.slice(0, -1)) {
      await user.click(screen.getByRole('checkbox', { name }));
      expect(button('Next')).toBeDisabled();
    }
    await user.click(screen.getByRole('checkbox', { name: SIN_DOCUMENTS.at(-1) }));

    expect(button('Next')).toBeEnabled();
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
