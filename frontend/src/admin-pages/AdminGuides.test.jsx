import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { guidesAdminApi } from '../admin-api';
import { adminLogIn } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

// #110/#23b (A9): the admin guide step editor. Admins create guides for tasks and build their
// steps as content (type, wording, branching, order); the student guide player reads them as is.

const field = (name) => screen.getByLabelText(name);
const button = (name) => screen.getByRole('button', { name });

// Clears the field and pastes the value: one input event instead of one per letter, so the long
// "create a guide" test stays well inside the 5 s limit on the slower CI runner.
async function type(user, label, value) {
  await user.clear(field(label));
  await user.paste(value);
}

async function fillSource(user, n) {
  await type(user, `Step ${n} source name`, 'Example source');
  await type(user, `Step ${n} source link`, 'https://example.org/source');
  // Date inputs take a whole value at once in jsdom (as in the Places tests).
  fireEvent.change(field(`Step ${n} last checked`), { target: { value: '2026-11-01' } });
}

async function openSin() {
  const [sin] = await guidesAdminApi.listGuides();
  renderApp(`/admin/guides/${sin.id}`);
  await screen.findByRole('heading', { level: 1, name: 'SIN guide' });
  return sin;
}

const stepTitles = () =>
  screen
    .getAllByRole('group', { name: /^Step \d+$/ })
    .map((group) => within(group).getByLabelText(/title$/).value);

beforeEach(async () => {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
});

describe('Admin guides list (#23b, A9)', () => {
  it('is in the admin menu and lists each guide with its task and number of steps', async () => {
    const user = userEvent.setup();
    renderApp('/admin/schools');
    await user.click(await screen.findByRole('link', { name: 'Guides' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Guides' })).toBeVisible();
    const row = await screen.findByRole('row', { name: /SIN guide/ });
    expect(within(row).getByText('Apply for a SIN')).toBeVisible();
    expect(within(row).getByText('6')).toBeVisible();
    expect(within(row).getByRole('link', { name: 'Edit SIN guide' })).toBeVisible();
  });
});

describe('Admin guide editor (#23b, A9)', () => {
  it('edits a step and changes the order (AC2, AC4)', async () => {
    const user = userEvent.setup();
    const sin = await openSin();

    await type(user, 'Step 1 title', 'What a SIN is');
    await user.click(button('Move step 2 up'));
    expect(stepTitles().slice(0, 2)).toEqual([
      'Do you have your study permit with the work condition?',
      'What a SIN is',
    ]);
    await user.click(button('Save guide'));

    expect(await screen.findByRole('heading', { level: 1, name: 'Guides' })).toBeVisible();
    expect(screen.getByText(/SIN guide saved/)).toBeVisible();
    const saved = await guidesAdminApi.getGuide(sin.id);
    expect(saved.version).toBe(2);
    expect(saved.steps.map((s) => s.id).slice(0, 2)).toEqual(['study-permit', 'about']);
    expect(saved.steps[1].title).toBe('What a SIN is');
    // What the editor doesn't show (SIN's online / in-person wording) is kept.
    expect(saved.steps.find((s) => s.id === 'apply').variants).toHaveProperty('in_person');
  });

  it('creates a guide for a task that has none, with a question that jumps ahead (AC1, AC3)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/guides');
    await user.click(await screen.findByRole('link', { name: 'New guide' }));
    await screen.findByRole('heading', { level: 1, name: 'New guide' });

    // A task can have one guide, so the SIN task is not offered.
    const tasks = within(field('Task'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(tasks).not.toContain('Apply for a SIN');
    await user.selectOptions(field('Task'), 'Enrol in MSI health coverage');
    await type(user, 'Guide title', 'Phone plan guide');
    await type(user, 'Back link wording', 'Back to the phone plan task');
    await type(user, 'Message when finished', 'Your phone plan task is marked Done.');
    await type(user, 'Finished screen heading', "You're done");

    await type(user, 'Step 1 title', 'Why you need a plan');
    await fillSource(user, 1);

    await user.click(button('Add step'));
    await user.selectOptions(field('Step 2 type'), 'Question');
    await type(user, 'Step 2 title', 'Do you already have a SIM card?');
    await fillSource(user, 2);
    await type(user, 'Step 2 answer 1', 'Yes');
    await type(user, 'Step 2 answer 2', 'No');

    await user.click(button('Add step'));
    await user.selectOptions(field('Step 3 type'), 'Checklist');
    await type(user, 'Step 3 title', 'Bring your ID');
    await fillSource(user, 3);
    await user.click(field('Step 3: every document must be ticked'));

    await user.click(button('Add step'));
    await user.selectOptions(field('Step 4 type'), 'Link out');
    await type(user, 'Step 4 title', 'Compare plans');
    await fillSource(user, 4);
    await type(user, 'Step 4 link text', 'Open the comparison site');
    await type(user, 'Step 4 link address', 'https://example.org/plans');

    // "Yes" skips the ID step and jumps to the comparison.
    await user.selectOptions(field('Step 2 answer 1 leads to'), 'Go to step 4: Compare plans');
    await user.click(button('Save guide'));

    await screen.findByRole('heading', { level: 1, name: 'Guides' });
    const row = screen.getByRole('row', { name: /Phone plan guide/ });
    expect(within(row).getByText('Enrol in MSI health coverage')).toBeVisible();
    expect(within(row).getByText('4')).toBeVisible();

    const created = (await guidesAdminApi.listGuides()).find((g) => g.title === 'Phone plan guide');
    const { steps } = await guidesAdminApi.getGuide(created.id);
    expect(steps.map((s) => s.type)).toEqual(['info', 'question', 'checklist', 'link_out']);
    expect(steps[1].options).toEqual([
      { value: 'yes', label: 'Yes', goTo: steps[3].id },
      { value: 'no', label: 'No' },
    ]);
    expect(steps[2]).toMatchObject({ items: 'task_documents', requireAll: true });
    expect(steps[3]).toMatchObject({ finish: true, link: { url: 'https://example.org/plans' } });
  });

  it("edits an answer's pause message and keeps its link and task (AC3)", async () => {
    const user = userEvent.setup();
    const sin = await openSin();

    expect(field('Step 2 answer 2 leads to')).toHaveDisplayValue('Pause the guide');
    await type(user, 'Step 2 answer 2 pause heading', 'Get your study permit first');
    await user.click(button('Save guide'));

    await screen.findByRole('heading', { level: 1, name: 'Guides' });
    const permit = (await guidesAdminApi.getGuide(sin.id)).steps.find(
      (s) => s.id === 'study-permit',
    );
    expect(permit.options[1].pause).toMatchObject({
      title: 'Get your study permit first',
      task: 'study-permit',
      link: { label: 'Contact your international student office' },
    });
  });

  it('shows the reason when the server refuses the guide, and keeps the edits', async () => {
    const user = userEvent.setup();
    const sin = await openSin();

    // The documents step has wording per answer to step 3, so it can't come before it.
    await user.click(button('Move step 4 up'));
    await user.click(button('Save guide'));

    expect(await screen.findByText(/varies by method, not an earlier question/)).toBeVisible();
    expect(stepTitles()[2]).toBe('Gather your documents');
    expect((await guidesAdminApi.getGuide(sin.id)).version).toBe(1);
  });

  it('removing a step sends answers that jumped to it on to the next step', async () => {
    const user = userEvent.setup();
    const sin = await openSin();
    await user.selectOptions(
      field('Step 3 answer 1 leads to'),
      'Go to step 5: Apply with Service Canada',
    );

    await user.click(button('Remove step 5'));
    expect(field('Step 3 answer 1 leads to')).toHaveDisplayValue('Next step');
    await user.click(button('Save guide'));

    await screen.findByRole('heading', { level: 1, name: 'Guides' });
    const { steps } = await guidesAdminApi.getGuide(sin.id);
    expect(steps).toHaveLength(5);
  });

  it('says what to fix and saves nothing while a step is incomplete', async () => {
    const user = userEvent.setup();
    const sin = await openSin();

    await user.click(button('Remove answer 2 from step 2'));
    await user.clear(field('Step 1 title'));
    await user.click(button('Save guide'));

    expect(await screen.findByText('A question needs 2 to 6 answers.')).toBeVisible();
    expect(screen.getByText('Give the step a title.')).toBeVisible();
    expect((await guidesAdminApi.getGuide(sin.id)).version).toBe(1);
  });

  it('a step can be added and its type changed until it is saved', async () => {
    const user = userEvent.setup();
    await openSin();

    await user.click(button('Add step'));
    expect(screen.getAllByRole('group', { name: /^Step \d+$/ })).toHaveLength(7);
    expect(field('Step 7 type')).toHaveDisplayValue('Info');
    expect(screen.queryByLabelText('Step 7 answer 1')).toBeNull();
    await user.selectOptions(field('Step 7 type'), 'Question');
    expect(field('Step 7 answer 1')).toBeVisible();
  });
});

// #180: how the guide form's fields link their hints and errors, pinned before Field is split up.
describe('Admin guide form fields', () => {
  const describeField = (box) => {
    const control = box.querySelector(':scope > input, :scope > textarea');
    if (!control) return null;
    const notes = [...box.querySelectorAll(':scope > span')].map(
      (note) => `${note.id}|${note.className}|${note.getAttribute('role')}`,
    );
    const attrs = [control.id, control.getAttribute('aria-invalid'), control.getAttribute('aria-describedby')];
    return [control.tagName, control.type, ...attrs, ...notes].join(' ');
  };

  it('describes each field by its error and hint', async () => {
    const user = userEvent.setup();
    await openSin();
    await user.clear(field('Guide title'));
    await user.click(button('Save guide'));
    await screen.findByText('Fill this in.');

    const fields = [...document.querySelectorAll('.admin-field')].map(describeField).filter(Boolean);
    expect(fields).toMatchInlineSnapshot(`
      [
        "INPUT text guide-title true guide-title-error guide-title-hint guide-title-hint|admin-hint|null guide-title-error||alert",
        "INPUT text guide-back_label  guide-back_label-hint guide-back_label-hint|admin-hint|null",
        "INPUT text guide-finished_message  guide-finished_message-hint guide-finished_message-hint|admin-hint|null",
        "INPUT text guide-finished_title  ",
        "TEXTAREA textarea guide-finished-body  guide-finished-body-hint guide-finished-body-hint|admin-hint|null",
        "INPUT text step-1-title  ",
        "TEXTAREA textarea step-1-text  step-1-text-hint step-1-text-hint|admin-hint|null",
        "INPUT text step-1-source-label  ",
        "INPUT url step-1-source-url  ",
        "INPUT date step-1-source-date  ",
        "INPUT text step-2-title  ",
        "TEXTAREA textarea step-2-text  step-2-text-hint step-2-text-hint|admin-hint|null",
        "INPUT text step-2-answer-1  ",
        "INPUT text step-2-answer-2  ",
        "INPUT text step-2-answer-2-pause-title  ",
        "TEXTAREA textarea step-2-answer-2-pause-text  step-2-answer-2-pause-text-hint step-2-answer-2-pause-text-hint|admin-hint|null",
        "INPUT text step-2-source-label  ",
        "INPUT url step-2-source-url  ",
        "INPUT date step-2-source-date  ",
        "INPUT text step-3-title  ",
        "TEXTAREA textarea step-3-text  step-3-text-hint step-3-text-hint|admin-hint|null",
        "INPUT text step-3-answer-1  ",
        "INPUT text step-3-answer-2  ",
        "INPUT text step-3-source-label  ",
        "INPUT url step-3-source-url  ",
        "INPUT date step-3-source-date  ",
        "INPUT text step-4-title  ",
        "TEXTAREA textarea step-4-text  step-4-text-hint step-4-text-hint|admin-hint|null",
        "INPUT text step-4-source-label  ",
        "INPUT url step-4-source-url  ",
        "INPUT date step-4-source-date  ",
        "INPUT text step-5-title  ",
        "TEXTAREA textarea step-5-text  step-5-text-hint step-5-text-hint|admin-hint|null",
        "INPUT text step-5-link-label  step-5-link-label-hint step-5-link-label-hint|admin-hint|null",
        "INPUT url step-5-link-url  ",
        "INPUT text step-5-source-label  ",
        "INPUT url step-5-source-url  ",
        "INPUT date step-5-source-date  ",
        "INPUT text step-6-title  ",
        "TEXTAREA textarea step-6-text  step-6-text-hint step-6-text-hint|admin-hint|null",
        "INPUT text step-6-source-label  ",
        "INPUT url step-6-source-url  ",
        "INPUT date step-6-source-date  ",
      ]
    `);
  });
});
