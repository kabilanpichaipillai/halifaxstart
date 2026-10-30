import { beforeEach, describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from './mockOnboardingApi';
import { getTask } from './mockChecklistApi';
import { finishGuide, getGuide, saveProgress, tickItem } from './mockGuideApi';
import { todayInHalifax } from '../utils/dates';

const SIN = 1;
const BANK = 5;
const PHONE = 3;
const TAXES = 14;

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
    expect(guide.progress).toEqual({
      step: 'about',
      answers: {},
      ticked: [],
      status: 'not_started',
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
    await saveProgress(SIN, { step: 'apply-method', answers: { 'study-permit': 'yes' } });

    expect((await getGuide(SIN)).progress).toMatchObject({
      step: 'apply-method',
      answers: { 'study-permit': 'yes' },
      status: 'in_progress',
    });
  });

  it('pauses the guide when the student has no study permit', async () => {
    const progress = await saveProgress(SIN, {
      step: 'study-permit',
      answers: { 'study-permit': 'no' },
    });

    expect(progress).toMatchObject({ step: 'study-permit', status: 'paused' });
  });

  it.each(['apply-method', 'documents', 'apply'])(
    'refuses to move a student with no permit on to %s',
    async (stepId) => {
      await rejects(
        saveProgress(SIN, {
          step: stepId,
          answers: { 'study-permit': 'no', 'apply-method': 'online' },
        }),
        409,
      );
    },
  );

  it('refuses a step whose earlier questions are unanswered', async () => {
    await rejects(
      saveProgress(SIN, { step: 'documents', answers: { 'study-permit': 'yes' } }),
      409,
    );
  });

  it('only accepts the guide’s own choices, so a SIN can never be saved', async () => {
    await rejects(saveProgress(SIN, { step: 'about', answers: { sin_number: '046454286' } }), 422);

    expect(JSON.stringify({ ...localStorage })).not.toContain('046454286');
  });

  it('ticks checklist items that are on the student’s path', async () => {
    await saveProgress(SIN, {
      step: 'documents',
      answers: { 'study-permit': 'yes', 'apply-method': 'online' },
    });

    await tickItem(SIN, 'passport', true);
    await tickItem(SIN, 'digital-copies', true);
    expect((await tickItem(SIN, 'passport', false)).ticked).toEqual(['digital-copies']);
    expect((await getGuide(SIN)).progress.ticked).toEqual(['digital-copies']);
  });

  it('refuses an item that is not on the checklist, or not on this path', async () => {
    await saveProgress(SIN, {
      step: 'documents',
      answers: { 'study-permit': 'yes', 'apply-method': 'in_person' },
    });

    await rejects(tickItem(SIN, 'boarding-pass', true), 422);
    await rejects(tickItem(SIN, 'digital-copies', true), 422);
    await rejects(tickItem(SIN, 'passport', 'yes'), 422);
  });

  it.each(['online', 'in_person'])(
    'finishing the %s path marks SIN Applied and unlocks Open a bank account',
    async (method) => {
      await saveProgress(SIN, {
        step: 'apply',
        answers: { 'study-permit': 'yes', 'apply-method': method },
      });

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
      expect((await getGuide(SIN)).progress).toMatchObject({ step: 'done', status: 'completed' });
    },
  );

  it('will not finish before the student reaches the application step', async () => {
    await saveProgress(SIN, { step: 'study-permit', answers: { 'study-permit': 'no' } });

    await rejects(finishGuide(SIN), 409);
    expect((await getTask(SIN)).status).toBe('not_started');
  });

  it('only lets the guide finish, not skip ahead to the last step', async () => {
    await rejects(
      saveProgress(SIN, {
        step: 'done',
        answers: { 'study-permit': 'yes', 'apply-method': 'online' },
      }),
      409,
    );
  });
});
