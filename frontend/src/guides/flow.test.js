import { describe, expect, it } from 'vitest';
import { SIN_GUIDE } from './sinGuide';
import { canFinish, canReach, FINISH, nextStep, PAUSED, previousStep, validAnswers } from './flow';

const HAS_PERMIT = { 'study-permit': 'yes' };
const SUBMITTED = { 'study-permit': 'yes', submitted: 'yes' };
const NOT_SUBMITTED = { 'study-permit': 'yes', submitted: 'no' };
const NO_PERMIT = { 'study-permit': 'no' };

describe('SIN guide content (#24, wireframes pp. 30–35)', () => {
  it('has the six steps from the wireframes, in order', () => {
    expect(SIN_GUIDE.steps.map(({ id, type }) => [id, type])).toEqual([
      ['about', 'info'],
      ['study-permit', 'question'],
      ['documents', 'checklist'],
      ['at-the-office', 'info'],
      ['apply', 'link_out'],
      ['submitted', 'question'],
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
    ['study-permit', HAS_PERMIT, 'documents'],
    ['documents', HAS_PERMIT, 'at-the-office'],
    ['at-the-office', HAS_PERMIT, 'apply'],
    ['apply', HAS_PERMIT, 'submitted'],
  ])('goes from %s to the next step', (from, answers, to) => {
    expect(nextStep(SIN_GUIDE, from, answers)).toBe(to);
  });

  it('pauses at step 2 when the student has no study permit (p. 32)', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', NO_PERMIT)).toBe(PAUSED);
  });

  it('finishes on "Yes" to "Did you submit your application?" (p. 35)', () => {
    expect(nextStep(SIN_GUIDE, 'submitted', SUBMITTED)).toBe(FINISH);
  });

  it('goes back to the application step on "No" (p. 34)', () => {
    expect(nextStep(SIN_GUIDE, 'submitted', NOT_SUBMITTED)).toBe('apply');
  });

  it('stays put on a question that has no answer yet', () => {
    expect(nextStep(SIN_GUIDE, 'study-permit', {})).toBeNull();
    expect(nextStep(SIN_GUIDE, 'submitted', HAS_PERMIT)).toBeNull();
  });

  it('goes back one step, and nowhere from the first', () => {
    expect(previousStep(SIN_GUIDE, 'documents')).toBe('study-permit');
    expect(previousStep(SIN_GUIDE, 'about')).toBeNull();
  });

  it('reaches every step with a study permit', () => {
    for (const { id } of SIN_GUIDE.steps) {
      expect(canReach(SIN_GUIDE, id, HAS_PERMIT), id).toBe(true);
    }
  });

  it('never reaches the application step without a study permit', () => {
    expect(canReach(SIN_GUIDE, 'study-permit', NO_PERMIT)).toBe(true);
    for (const id of ['documents', 'at-the-office', 'apply', 'submitted']) {
      expect(canReach(SIN_GUIDE, id, NO_PERMIT), id).toBe(false);
    }
  });

  it('needs every earlier question answered to reach a step', () => {
    expect(canReach(SIN_GUIDE, 'documents', {})).toBe(false);
    expect(canReach(SIN_GUIDE, 'not-a-step', HAS_PERMIT)).toBe(false);
  });

  it.each([
    ['a permit and a submitted application', SUBMITTED, true],
    ['an application not submitted yet', NOT_SUBMITTED, false],
    ['no study permit', { ...NO_PERMIT, submitted: 'yes' }, false],
    ['no answers', {}, false],
  ])('can finish with %s: %s', (_case, answers, expected) => {
    expect(canFinish(SIN_GUIDE, answers)).toBe(expected);
  });

  it.each([
    ['both answers', SUBMITTED, true],
    ['no answers yet', {}, true],
    ['an unknown choice', { 'study-permit': 'maybe' }, false],
    ['an answer to a step that is not a question', { about: 'yes' }, false],
    ['anything else, like a SIN', { sin_number: '123456789' }, false],
  ])('checks answers: %s', (_case, answers, valid) => {
    expect(validAnswers(SIN_GUIDE, answers)).toBe(valid);
  });
});
