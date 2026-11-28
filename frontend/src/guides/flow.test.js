import { describe, expect, it } from 'vitest';
import {
  canContinue,
  canFinish,
  canReach,
  FINISH,
  nextStep,
  PAUSED,
  previousStep,
  stepFor,
  validAnswers,
} from './flow';

const HAS_PERMIT = { 'study-permit': 'yes' };
const NO_PERMIT = { 'study-permit': 'no' };
const ONLINE = { 'study-permit': 'yes', method: 'online' };
const IN_PERSON = { 'study-permit': 'yes', method: 'in_person' };
// A SIN-shaped guide, like backend/tests/test_guide_flow.py: the real content is seeded on the
// backend (guides.json) and its tests check it.
const SIN_GUIDE = {
  steps: [
    { id: 'about', type: 'info' },
    {
      id: 'study-permit',
      type: 'question',
      options: [{ value: 'yes' }, { value: 'no', pause: { title: 'Get a permit' } }],
    },
    { id: 'method', type: 'question', options: [{ value: 'online' }, { value: 'in_person' }] },
    { id: 'documents', type: 'checklist' },
    { id: 'apply', type: 'link_out' },
    { id: 'confirm', type: 'info', finish: true },
  ],
};

describe('guide flow', () => {
  it.each([
    ['about', {}, 'study-permit'],
    ['study-permit', HAS_PERMIT, 'method'],
    ['method', ONLINE, 'documents'],
    ['method', IN_PERSON, 'documents'],
    ['documents', ONLINE, 'apply'],
    ['apply', ONLINE, 'confirm'],
  ])('goes from %s to the next step', (from, answers, to) => {
    expect(nextStep(SIN_GUIDE, from, answers)).toBe(to);
  });

  it('pauses at step 2 when the student has no study permit (p. 32)', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', NO_PERMIT)).toBe(PAUSED);
  });

  it.each([
    ['online', ONLINE],
    ['in person', IN_PERSON],
  ])('finishes on the confirmation screen (%s)', (_case, answers) => {
    expect(nextStep(SIN_GUIDE, 'confirm', answers)).toBe(FINISH);
  });

  it('stays put on a question that has no answer yet', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', {})).toBeNull();
    expect(nextStep(SIN_GUIDE, 'method', HAS_PERMIT)).toBeNull();
  });

  it('goes back one step, and nowhere from the first', () => {
    expect(previousStep(SIN_GUIDE, 'documents')).toBe('method');
    expect(previousStep(SIN_GUIDE, 'about')).toBeNull();
  });

  it('reaches every step with a study permit and a method', () => {
    for (const { id } of SIN_GUIDE.steps) {
      expect(canReach(SIN_GUIDE, id, ONLINE), id).toBe(true);
    }
  });

  it('never reaches the application step without a study permit', () => {
    expect(canReach(SIN_GUIDE, 'study-permit', NO_PERMIT)).toBe(true);
    for (const id of ['method', 'documents', 'apply', 'confirm']) {
      expect(canReach(SIN_GUIDE, id, { ...NO_PERMIT, method: 'online' }), id).toBe(false);
    }
  });

  it('needs every earlier question answered to reach a step', () => {
    expect(canReach(SIN_GUIDE, 'documents', HAS_PERMIT)).toBe(false);
    expect(canReach(SIN_GUIDE, 'not-a-step', ONLINE)).toBe(false);
  });

  it.each([
    ['a permit, online', ONLINE, true],
    ['a permit, in person', IN_PERSON, true],
    ['no method yet', HAS_PERMIT, false],
    ['no study permit', { ...NO_PERMIT, method: 'online' }, false],
    ['no answers', {}, false],
  ])('can finish with %s: %s', (_case, answers, expected) => {
    expect(canFinish(SIN_GUIDE, answers)).toBe(expected);
  });

  it.each([
    ['both answers', ONLINE, true],
    ['no answers yet', {}, true],
    ['an unknown choice', { 'study-permit': 'maybe' }, false],
    ['an unknown method', { method: 'by_mail' }, false],
    ['an answer to a step that is not a question', { about: 'yes' }, false],
    ['anything else, like a SIN', { sin_number: '123456789' }, false],
  ])('checks answers: %s', (_case, answers, valid) => {
    expect(validAnswers(SIN_GUIDE, answers)).toBe(valid);
  });
});

describe('stepFor: content that depends on an earlier answer (#24 online / in person)', () => {
  const step = {
    id: 'apply',
    type: 'link_out',
    title: 'Apply',
    variesBy: 'method',
    variants: {
      online: { title: 'Apply online', link: { label: 'Open', url: 'https://a' } },
      // The API sends unset variant fields as null; they keep the step's own value.
      in_person: { title: 'Visit an office', showsPlace: true, link: null },
    },
  };

  it('takes the chosen variant over the step', () => {
    const chosen = stepFor(step, IN_PERSON);

    expect(chosen.title).toBe('Visit an office');
    expect(chosen.showsPlace).toBe(true);
    expect(chosen.variants).toBeUndefined();
  });

  it('switches when the answer changes', () => {
    expect(stepFor(step, ONLINE).link).toEqual({ label: 'Open', url: 'https://a' });
    expect(stepFor(step, ONLINE).showsPlace).toBeUndefined();
  });

  it('keeps its own content when the question is unanswered or the step has no variants', () => {
    expect(stepFor(step, HAS_PERMIT).title).toBe('Apply');
    expect(stepFor({ id: 'about', type: 'info', title: 'About' }, ONLINE).title).toBe('About');
  });
});

describe('canContinue (#23: what Next waits for on each step)', () => {
  const question = SIN_GUIDE.steps[1];
  const documents = { id: 'documents', type: 'checklist' };
  const requireAll = { ...documents, requireAll: true };
  const task = (ticked, required = ['Passport', 'Study permit']) => ({
    required_documents: required,
    ticked_documents: ticked,
  });

  it('waits for a question to be answered', () => {
    expect(canContinue(question, {}, task([]))).toBe(false);
    expect(canContinue(question, HAS_PERMIT, task([]))).toBe(true);
  });

  it('lets info and link-out steps through (opening the link counts as done)', () => {
    expect(canContinue({ id: 'about', type: 'info' }, {}, task([]))).toBe(true);
    expect(canContinue({ id: 'apply', type: 'link_out' }, {}, task([]))).toBe(true);
  });

  it('treats a checklist as a reminder unless the guide asks for every tick', () => {
    expect(canContinue(documents, {}, task([]))).toBe(true);
  });

  it.each([
    [[], false],
    [['Passport'], false],
    [['Passport', 'Study permit'], true],
    [['Study permit', 'Passport'], true],
  ])('with requireAll, ticked %j can continue: %s', (ticked, expected) => {
    expect(canContinue(requireAll, {}, task(ticked))).toBe(expected);
  });

  it('with requireAll and no documents to tick, can continue', () => {
    expect(canContinue(requireAll, {}, task([], []))).toBe(true);
  });
});

// #23a AC2: an answer can send the student to a different step (goTo), skipping the ones between.
describe('branching with goTo', () => {
  const BRANCHING = {
    steps: [
      {
        id: 'kind',
        type: 'question',
        options: [{ value: 'new', goTo: 'apply' }, { value: 'renew' }],
      },
      { id: 'old-card', type: 'question', options: [{ value: 'yes' }, { value: 'no' }] },
      { id: 'apply', type: 'info', finish: true },
    ],
  };
  const NEW = { kind: 'new' };
  const RENEW = { kind: 'renew' };

  it('jumps to the step the answer names', () => {
    expect(nextStep(BRANCHING, 'kind', NEW)).toBe('apply');
  });

  it('reaches and finishes on the jumped-to step without the skipped question', () => {
    expect(canReach(BRANCHING, 'apply', NEW)).toBe(true);
    expect(canFinish(BRANCHING, NEW)).toBe(true);
  });

  it('does not reach the question the answer jumped over', () => {
    expect(canReach(BRANCHING, 'old-card', NEW)).toBe(false);
  });

  it('the other answer still needs every step', () => {
    expect(canReach(BRANCHING, 'apply', RENEW)).toBe(false);
    expect(canFinish(BRANCHING, { ...RENEW, 'old-card': 'yes' })).toBe(true);
  });

  it('Back returns to the step the student came from, not the one above in the list', () => {
    expect(previousStep(BRANCHING, 'apply', NEW)).toBe('kind');
    expect(previousStep(BRANCHING, 'apply', { ...RENEW, 'old-card': 'no' })).toBe('old-card');
    expect(previousStep(BRANCHING, 'kind', NEW)).toBeNull();
  });

  it('an answer that loops back never hangs', () => {
    const looping = {
      steps: [
        { id: 'a', type: 'question', options: [{ value: 'again', goTo: 'a' }] },
        { id: 'b', type: 'info', finish: true },
      ],
    };
    expect(canReach(looping, 'b', { a: 'again' })).toBe(false);
  });
});
