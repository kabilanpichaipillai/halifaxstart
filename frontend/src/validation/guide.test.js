import { describe, expect, it } from 'vitest';
import {
  answerValue,
  checkGuidePayload,
  emptyStep,
  MAX_ANSWERS,
  MAX_STEPS,
  toGuideForm,
  toGuidePayload,
  validateGuide,
} from './guide';

// #110/#23b (A9): the guide editor's rules. They mirror the backend's (guide_content.py) so the
// form says what to fix before saving, and add two the player needs: the guide must be able to
// finish (the last step is not a question) and a link-out step needs its link.

const SOURCE = {
  label: 'Service Canada',
  url: 'https://example.org/sin',
  last_verified_at: '2026-11-01',
};

function step(overrides = {}) {
  return { ...emptyStep([]), title: 'A step', source: { ...SOURCE }, ...overrides };
}

function question(answers, overrides = {}) {
  return step({
    type: 'question',
    options: answers.map((label) => ({
      label,
      value: '',
      leads: 'next',
      goTo: '',
      pauseTitle: '',
      pauseBody: '',
      extra: {},
    })),
    ...overrides,
  });
}

function form(steps, overrides = {}) {
  const ids = [];
  const withIds = steps.map((s, index) => {
    const id = s.id || `step-${index + 1}`;
    ids.push(id);
    return { ...s, id };
  });
  return {
    task_id: '3',
    title: 'Phone plan guide',
    back_label: 'Back to the task',
    finished_message: 'Your task is marked Done.',
    finished_title: "You're done",
    finished_body: '',
    steps: withIds,
    ...overrides,
  };
}

describe('validateGuide', () => {
  it('accepts a guide with mixed steps', () => {
    const guide = form([
      step(),
      question(['Yes', 'No']),
      step({ type: 'checklist', requireAll: true }),
      step({ type: 'link_out', link: { label: 'Open the site', url: 'https://example.org' } }),
      step(),
    ]);
    expect(validateGuide(guide, { isNew: true })).toEqual({});
  });

  it('needs the wording around the steps, and a task for a new guide', () => {
    const errors = validateGuide(
      form([step()], {
        task_id: '',
        title: ' ',
        back_label: '',
        finished_message: '',
        finished_title: '',
      }),
      { isNew: true },
    );
    expect(Object.keys(errors).sort()).toEqual(
      ['back_label', 'finished_message', 'finished_title', 'task_id', 'title'].sort(),
    );
  });

  it('needs every step to have a title and a full source', () => {
    const errors = validateGuide(
      form([step({ title: '', source: { label: '', url: 'not-a-link', last_verified_at: '' } })]),
      {},
    );
    expect(errors).toMatchObject({
      'step-0-title': expect.any(String),
      'step-0-source': expect.any(String),
    });
  });

  it.each([
    [1, false],
    [2, true],
    [MAX_ANSWERS, true],
    [MAX_ANSWERS + 1, false],
  ])('a question with %i answers is valid: %s', (count, valid) => {
    const answers = Array.from({ length: count }, (_, i) => `Answer ${i + 1}`);
    const errors = validateGuide(form([question(answers), step()]), {});
    expect('step-0-options' in errors).toBe(!valid);
  });

  it.each([
    [MAX_STEPS, true],
    [MAX_STEPS + 1, false],
  ])('a guide with %i steps is valid: %s', (count, valid) => {
    const errors = validateGuide(form(Array.from({ length: count }, () => step())), {});
    expect('steps' in errors).toBe(!valid);
  });

  it('needs at least one step', () => {
    expect(validateGuide(form([]), {})).toHaveProperty('steps');
  });

  it('needs answers worded differently, with letters or numbers', () => {
    expect(validateGuide(form([question(['Yes', 'yes']), step()]), {})).toHaveProperty(
      'step-0-options',
    );
    expect(validateGuide(form([question(['?', 'No']), step()]), {})).toHaveProperty(
      'step-0-options',
    );
  });

  it('a jump must go to another step, and a pause needs a heading', () => {
    const jumpToItself = question(['Yes', 'No']);
    jumpToItself.options[0] = { ...jumpToItself.options[0], leads: 'goto', goTo: 'step-1' };
    expect(validateGuide(form([jumpToItself, step()]), {})).toHaveProperty('step-0-options');

    const pauseWithoutHeading = question(['Yes', 'No']);
    pauseWithoutHeading.options[1] = { ...pauseWithoutHeading.options[1], leads: 'pause' };
    expect(validateGuide(form([pauseWithoutHeading, step()]), {})).toHaveProperty('step-0-options');
  });

  it('the last step finishes the guide, so it cannot be a question', () => {
    expect(validateGuide(form([step(), question(['Yes', 'No'])]), {})).toHaveProperty(
      'step-1-type',
    );
  });

  it('a link-out step needs its link text and an http(s) address', () => {
    const noLink = step({ type: 'link_out', link: { label: '', url: 'example.org' } });
    expect(validateGuide(form([noLink, step()]), {})).toHaveProperty('step-0-link');
  });

  it("a link-out step's link can come from its variants instead (SIN's online / in person)", () => {
    const viaVariants = step({
      type: 'link_out',
      link: { label: '', url: '' },
      extra: {
        variesBy: 'method',
        variants: {
          online: { link: { label: 'Apply online', url: 'https://example.org/online' } },
          in_person: { link: { label: 'Find an office', url: 'https://example.org/office' } },
        },
      },
    });
    expect(validateGuide(form([viaVariants, step()]), {})).not.toHaveProperty('step-0-link');
  });
});

describe('answerValue', () => {
  it.each([
    ['Yes, I have it', 'yes-i-have-it'],
    ['  In person  ', 'in-person'],
    ['Option 2', 'option-2'],
    ['?', ''],
  ])('%j becomes %j', (label, value) => {
    expect(answerValue(label)).toBe(value);
  });
});

describe('toGuidePayload / toGuideForm', () => {
  const saved = {
    id: 1,
    title: 'SIN guide',
    back_label: 'Back',
    finished_message: 'Done.',
    finished_title: 'Finished',
    finished_body: ['Come back later.'],
    steps: [
      { id: 'about', type: 'info', title: 'About', body: ['One.', 'Two.'], source: SOURCE },
      {
        id: 'permit',
        type: 'question',
        title: 'Permit?',
        body: [],
        source: SOURCE,
        options: [
          { value: 'yes', label: 'Yes', goTo: 'apply' },
          {
            value: 'no',
            label: 'No',
            pause: { title: 'Get one', body: ['Ask the office.'], task: 'study-permit' },
          },
        ],
      },
      {
        id: 'docs',
        type: 'checklist',
        title: 'Documents',
        body: [],
        source: SOURCE,
        items: 'task_documents',
        variesBy: 'permit',
        variants: { yes: { title: 'Bring these' } },
      },
      {
        id: 'apply',
        type: 'link_out',
        title: 'Apply',
        body: [],
        source: SOURCE,
        link: { label: 'Go', url: 'https://x.org' },
        finish: true,
      },
    ],
  };

  it('round-trips a saved guide, keeping fields the editor does not show', () => {
    expect(toGuidePayload(toGuideForm(saved))).toEqual({
      title: 'SIN guide',
      back_label: 'Back',
      finished_message: 'Done.',
      finished_title: 'Finished',
      finished_body: ['Come back later.'],
      steps: saved.steps.map(({ ...s }) => s),
    });
  });

  it('marks only the last step as finishing, after a reorder', () => {
    const guideForm = toGuideForm(saved);
    guideForm.steps = [guideForm.steps[3], ...guideForm.steps.slice(0, 3)];
    guideForm.steps[3] = { ...guideForm.steps[3], type: 'info' };
    const steps = toGuidePayload(guideForm).steps;
    expect(steps.map((s) => Boolean(s.finish))).toEqual([false, false, false, true]);
  });

  it('turns text boxes into paragraphs and answers into values', () => {
    const guideForm = form([
      question(['Yes, I do', 'Not yet']),
      step({ body: 'First.\n\n  Second.  \n' }),
    ]);
    const { steps } = toGuidePayload(guideForm);
    expect(steps[0].options.map((o) => o.value)).toEqual(['yes-i-do', 'not-yet']);
    expect(steps[1].body).toEqual(['First.', 'Second.']);
  });

  it('only sends requireAll when the checklist asks for every tick', () => {
    const { steps } = toGuidePayload(
      form([
        step({ type: 'checklist', requireAll: false }),
        step({ type: 'checklist', requireAll: true }),
        step(),
      ]),
    );
    expect(steps[0]).not.toHaveProperty('requireAll');
    expect(steps[0].items).toBe('task_documents');
    expect(steps[1].requireAll).toBe(true);
  });
});

describe('checkGuidePayload (the server rules the mock applies)', () => {
  const payload = (steps) => ({
    title: 'G',
    back_label: 'B',
    finished_message: 'M',
    finished_title: 'T',
    finished_body: [],
    steps,
  });

  it('passes a valid guide', () => {
    expect(checkGuidePayload(payload([{ id: 'a', type: 'info', finish: true }]))).toBeNull();
  });

  it.each([
    [
      'repeated step ids',
      [
        { id: 'a', type: 'info' },
        { id: 'a', type: 'info', finish: true },
      ],
    ],
    ['an unknown type', [{ id: 'a', type: 'video', finish: true }]],
    [
      'a question with one answer',
      [
        { id: 'a', type: 'question', options: [{ value: 'x' }] },
        { id: 'b', type: 'info', finish: true },
      ],
    ],
    [
      'a jump to an unknown step',
      [
        { id: 'a', type: 'question', options: [{ value: 'x', goTo: 'z' }, { value: 'y' }] },
        { id: 'b', type: 'info', finish: true },
      ],
    ],
    [
      'a finish before the last step',
      [
        { id: 'a', type: 'info', finish: true },
        { id: 'b', type: 'info' },
      ],
    ],
  ])('refuses %s with a message naming the step', (_, steps) => {
    expect(checkGuidePayload(payload(steps))).toMatch(/step/);
  });

  // #180: pins the exact message before the finish check moves into its own function.
  it('says which step finishes the guide too early', () => {
    const steps = [
      { id: 'intro', type: 'info' },
      { id: 'early', type: 'info', finish: true },
      { id: 'last', type: 'info', finish: true },
    ];

    expect(checkGuidePayload(payload(steps))).toBe('step early finishes the guide but is not the last step');
  });
});
