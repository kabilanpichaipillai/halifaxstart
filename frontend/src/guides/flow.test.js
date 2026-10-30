import { describe, expect, it } from 'vitest';
import { SIN_GUIDE } from './sinGuide';
import { canReach, nextStep, PAUSED, previousStep, validAnswers, visibleItems } from './flow';

const YES_ONLINE = { 'study-permit': 'yes', 'apply-method': 'online' };
const YES_IN_PERSON = { 'study-permit': 'yes', 'apply-method': 'in_person' };
const NO_PERMIT = { 'study-permit': 'no' };

const step = (id) => SIN_GUIDE.steps.find((item) => item.id === id);

describe('SIN guide content (#24)', () => {
  it('has the six steps from the story, in order', () => {
    expect(SIN_GUIDE.steps.map(({ id, type }) => [id, type])).toEqual([
      ['about', 'info'],
      ['study-permit', 'question'],
      ['apply-method', 'question'],
      ['documents', 'checklist'],
      ['apply', 'link_out'],
      ['done', 'info'],
    ]);
  });

  it('records a source link and a verified date on every step', () => {
    for (const { id, source } of SIN_GUIDE.steps) {
      expect(source?.url, id).toMatch(/^https:\/\//);
      expect(source?.last_verified_at, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('only asks questions with fixed choices, so there is nowhere to type a SIN', () => {
    const questions = SIN_GUIDE.steps.filter(({ type }) => type === 'question');
    for (const { id, options } of questions) {
      expect(options.length, id).toBeGreaterThan(1);
    }
  });
});

describe('guide flow', () => {
  it.each([
    ['about', {}, 'study-permit'],
    ['study-permit', YES_ONLINE, 'apply-method'],
    ['apply-method', YES_ONLINE, 'documents'],
    ['documents', YES_ONLINE, 'apply'],
    ['apply', YES_ONLINE, 'done'],
  ])('goes from %s to the next step', (from, answers, to) => {
    expect(nextStep(SIN_GUIDE, from, answers)).toBe(to);
  });

  it('pauses at the study permit question when the student has no permit', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', NO_PERMIT)).toBe(PAUSED);
  });

  it('stays put on a question that has no answer yet', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', {})).toBeNull();
    expect(nextStep(SIN_GUIDE, 'apply-method', { 'study-permit': 'yes' })).toBeNull();
  });

  it('goes back one step, and nowhere from the first', () => {
    expect(previousStep(SIN_GUIDE, 'documents')).toBe('apply-method');
    expect(previousStep(SIN_GUIDE, 'about')).toBeNull();
  });

  it.each([
    ['online', YES_ONLINE],
    ['in person', YES_IN_PERSON],
  ])('reaches every step on the %s path', (_path, answers) => {
    for (const { id } of SIN_GUIDE.steps) {
      expect(canReach(SIN_GUIDE, id, answers), id).toBe(true);
    }
  });

  it('never reaches the application step without a study permit', () => {
    const answers = { ...NO_PERMIT, 'apply-method': 'online' };

    expect(canReach(SIN_GUIDE, 'study-permit', answers)).toBe(true);
    expect(canReach(SIN_GUIDE, 'apply-method', answers)).toBe(false);
    expect(canReach(SIN_GUIDE, 'apply', answers)).toBe(false);
    expect(canReach(SIN_GUIDE, 'done', answers)).toBe(false);
  });

  it('needs every earlier question answered to reach a step', () => {
    expect(canReach(SIN_GUIDE, 'documents', { 'study-permit': 'yes' })).toBe(false);
    expect(canReach(SIN_GUIDE, 'not-a-step', YES_ONLINE)).toBe(false);
  });

  it.each([
    ['both answers', YES_ONLINE, true],
    ['no answers yet', {}, true],
    ['an unknown choice', { 'study-permit': 'maybe' }, false],
    ['an answer to a step that is not a question', { about: 'yes' }, false],
    ['anything else, like a SIN', { sin_number: '123456789' }, false],
  ])('checks answers: %s', (_case, answers, valid) => {
    expect(validAnswers(SIN_GUIDE, answers)).toBe(valid);
  });

  it('adds the digital copies item to the document checklist only for online applications', () => {
    const items = (answers) => visibleItems(step('documents'), answers).map(({ id }) => id);

    expect(items(YES_ONLINE)).toEqual(['study-permit', 'passport', 'enrolment', 'digital-copies']);
    expect(items(YES_IN_PERSON)).toEqual(['study-permit', 'passport', 'enrolment']);
  });
});
