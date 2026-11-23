import { beforeEach, describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from './mockOnboardingApi';
import { getTask } from './mockChecklistApi';
import { finishGuide, getGuide, saveProgress } from './mockGuideApi';
import { todayInHalifax } from '../utils/dates';

const SIN = 1;
const PHONE = 3;
const STUDY_PERMIT = 4;
const BANK = 5;
const TAXES = 14;

const HAS_PERMIT = { 'study-permit': 'yes' };

async function signInOnboarded({ isInternational = true } = {}) {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: null,
      arrival_date: todayInHalifax(),
      home_country: 'IN',
      is_international: isInternational,
    },
    'international',
  );
  await completeOnboarding();
}

async function rejects(promise, status) {
  await expect(promise).rejects.toMatchObject({ status });
}

describe('mock guide API (#24)', () => {
  beforeEach(signInOnboarded);

  it('opens the SIN guide on its first step', async () => {
    const guide = await getGuide(SIN);

    expect(guide.task_id).toBe(SIN);
    expect(guide.steps).toHaveLength(6);
    expect(guide.progress).toEqual({ step: 'about', answers: {}, status: 'not_started' });
  });

  it('links the "no study permit" pause to the study permit task (p. 32)', async () => {
    const permitStep = (await getGuide(SIN)).steps.find(({ id }) => id === 'study-permit');
    const notYet = permitStep.options.find(({ value }) => value === 'no');

    expect(notYet.pause.task).toEqual({ id: STUDY_PERMIT, title: 'Check your study permit' });
  });

  it('points the "no study permit" pause to the international student office (#24)', async () => {
    const permitStep = (await getGuide(SIN)).steps.find(({ id }) => id === 'study-permit');
    const notYet = permitStep.options.find(({ value }) => value === 'no');

    expect(notYet.pause.link).toEqual({
      label: 'Contact your international student office',
      url: expect.stringMatching(/^https:\/\//),
    });
  });

  it('is a 404 for a task without a guide, or one that is not on the checklist', async () => {
    await rejects(getGuide(PHONE), 404);
    await rejects(getGuide(999), 404);

    await logOut();
    await signInOnboarded({ isInternational: false });
    await rejects(getGuide(SIN), 404);
  });

  it('asks for sign-in', async () => {
    await logOut();

    await rejects(getGuide(SIN), 401);
  });

  it('saves the step and answers so the guide resumes where the student left it', async () => {
    await saveProgress(SIN, { step: 'at-the-office', answers: HAS_PERMIT });

    expect((await getGuide(SIN)).progress).toEqual({
      step: 'at-the-office',
      answers: HAS_PERMIT,
      status: 'in_progress',
    });
  });

  it('pauses the guide on step 2 when the student has no study permit', async () => {
    const progress = await saveProgress(SIN, {
      step: 'study-permit',
      answers: { 'study-permit': 'no' },
    });

    expect(progress).toEqual({
      step: 'study-permit',
      answers: { 'study-permit': 'no' },
      status: 'paused',
    });
  });

  it.each(['documents', 'at-the-office', 'apply', 'submitted'])(
    'refuses to move a student with no permit on to %s',
    async (stepId) => {
      await rejects(saveProgress(SIN, { step: stepId, answers: { 'study-permit': 'no' } }), 409);
    },
  );

  it('refuses a step whose earlier questions are unanswered', async () => {
    await rejects(saveProgress(SIN, { step: 'documents', answers: {} }), 409);
  });

  it('only accepts the guide’s own choices, so a SIN can never be saved', async () => {
    await rejects(saveProgress(SIN, { step: 'about', answers: { sin_number: '046454286' } }), 422);

    expect(JSON.stringify({ ...localStorage })).not.toContain('046454286');
  });

  it('finishing marks SIN Applied and unlocks what waits on it (p. 35)', async () => {
    await saveProgress(SIN, { step: 'submitted', answers: { ...HAS_PERMIT, submitted: 'yes' } });

    const result = await finishGuide(SIN);

    // In the seeded library, File your taxes also waits on SIN.
    expect(result).toEqual({
      status: 'applied',
      unlocked: [
        { id: BANK, title: 'Open a bank account' },
        { id: TAXES, title: 'File your taxes' },
      ],
    });
    expect((await getTask(SIN)).status).toBe('applied');
    expect((await getTask(BANK)).locked).toBe(false);
    expect((await getGuide(SIN)).progress.status).toBe('completed');
  });

  it.each([
    ['without a study permit', { 'study-permit': 'no' }, 'study-permit'],
    ['before saying the application was submitted', HAS_PERMIT, 'submitted'],
    ['when the application was not submitted', { ...HAS_PERMIT, submitted: 'no' }, 'submitted'],
  ])('will not finish %s', async (_case, answers, step) => {
    await saveProgress(SIN, { step, answers });

    await rejects(finishGuide(SIN), 409);
    expect((await getTask(SIN)).status).toBe('not_started');
  });
});
