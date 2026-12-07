import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from './mockOnboardingApi';
import {
  addPersonalTask,
  getTask,
  getVisitPack,
  reportProblem,
  resetMockChecklist,
  saveTaskFeedback,
  setDocumentTick,
  setMockTaskLibrary,
} from './mockChecklistApi';

/*
 * #180: what the mock checklist API answers, pinned before getTask, getVisitPack, setDocumentTick,
 * isValidPersonalTask, saveTaskFeedback and reportProblem are split up.
 */
const outcome = (promise) => promise.then((value) => value, (error) => `${error.status} ${error.message}`);

const base = {
  short_description: 'Short.',
  category: 'settling_in',
  priority_group: 'do_soon',
  estimated_time_minutes: 30,
  is_international_only: false,
  school_ids: [],
  deadline_type: 'none',
  depends_on: [],
};
const LIBRARY = [
  { ...base, id: 1, slug: 'bare', title: 'No details' },
  {
    ...base,
    id: 2,
    slug: 'full',
    title: 'With details',
    details: {
      full_description: 'All of it.',
      required_documents: ['Passport', 'Lease'],
      official_links: [{ label: 'Site', url: 'https://example.org' }],
      source_url: 'https://example.org/source',
      last_verified_at: '2026-10-01',
      is_application: true,
      has_guide: true,
      place: 'service-canada-halifax',
    },
  },
];

beforeEach(async () => {
  setMockTaskLibrary(LIBRARY);
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    { school_id: 'DAL', program: null, arrival_date: '2026-08-24', home_country: 'IN', is_international: true },
    'international',
  );
  await completeOnboarding();
});

afterEach(() => resetMockChecklist());

describe('mock task details', () => {
  it('fills in defaults for a task without details', async () => {
    expect(await getTask(1)).toMatchObject({
      full_description: 'Short.',
      required_documents: [],
      ticked_documents: [],
      official_links: [],
      source_url: null,
      last_verified_at: null,
      is_application: false,
      has_guide: false,
      place: null,
    });
  });

  it('returns a task’s own details', async () => {
    expect(await getTask(2)).toMatchObject({
      full_description: 'All of it.',
      required_documents: ['Passport', 'Lease'],
      source_url: 'https://example.org/source',
      last_verified_at: '2026-10-01',
      is_application: true,
      has_guide: true,
    });
  });

  it('gives 404 for a task that is not on the checklist', async () => {
    expect(await outcome(getTask(99))).toBe('404 Task not found');
  });
});

describe('mock visit pack', () => {
  it('refuses a task with no office, and gives one with its documents and the official page', async () => {
    expect(await outcome(getVisitPack(1, '2026-12-01'))).toBe('404 This task has no office to visit');
    expect(await outcome(getVisitPack(99, '2026-12-01'))).toBe('404 Task not found');
    expect(await getVisitPack(2, '2026-12-01')).toMatchObject({
      task_id: 2,
      required_documents: ['Passport', 'Lease'],
      official_url: 'https://example.org/source',
      directions: { from_campus: true },
    });
  });
});

describe('mock document ticks', () => {
  it.each([
    ['a tick that is not true or false', 2, 'Passport', 'yes', '422 Invalid tick'],
    ['a task that is not on the checklist', 99, 'Passport', true, '404 Task not found'],
    ['a document the task does not have', 2, 'Visa', true, "422 Not one of this task's documents"],
    ['a task without documents', 1, 'Passport', true, "422 Not one of this task's documents"],
  ])('refuses %s', async (_, taskId, document, ticked, expected) => {
    expect(await outcome(setDocumentTick(taskId, document, ticked))).toBe(expected);
  });

  it('ticks and unticks a document', async () => {
    expect(await setDocumentTick(2, 'Lease', true)).toEqual({ id: 2, ticked_documents: ['Lease'] });
    expect(await setDocumentTick(2, 'Passport', true)).toEqual({ id: 2, ticked_documents: ['Passport', 'Lease'] });
    expect(await setDocumentTick(2, 'Lease', false)).toEqual({ id: 2, ticked_documents: ['Passport'] });
  });
});

describe('mock personal task rules', () => {
  it.each([
    ['a blank title', { title: '   ' }],
    ['a title that is not text', { title: 5 }],
    ['a title over 255', { title: 'x'.repeat(256) }],
    ['a date in another format', { title: 'Boots', due_date: '01/12/2026' }],
    ['notes that are not text', { title: 'Boots', notes: null }],
    ['notes over 1000', { title: 'Boots', notes: 'x'.repeat(1001) }],
  ])('refuses %s', async (_, input) => {
    expect(await outcome(addPersonalTask(input))).toBe('422 Invalid task');
  });

  it('accepts the limits', async () => {
    const task = await addPersonalTask({ title: ` ${'x'.repeat(255)} `, due_date: '2026-12-31', notes: 'x'.repeat(1000) });
    expect(task.title).toHaveLength(255);
  });
});

describe('mock feedback and reports', () => {
  it.each([
    ['no choice', { comment: 'Hi' }, '422 Choose helpful or not helpful'],
    ['a comment over 500', { is_helpful: true, comment: 'x'.repeat(501) }, '422 Comment is too long'],
    ['a SIN in the comment', { is_helpful: false, comment: 'My SIN is 046 454 286' }, "422 Please don't include a Social Insurance Number"],
    ['a task not on the checklist', { is_helpful: true }, '404 Task not found'],
  ])('refuses feedback with %s', async (_, input, expected) => {
    const taskId = expected.startsWith('404') ? 99 : 2;
    expect(await outcome(saveTaskFeedback(taskId, input))).toBe(expected);
  });

  it('saves feedback with a cleaned comment, or none', async () => {
    expect(await saveTaskFeedback(2, { is_helpful: true, comment: '  Clear.  ' })).toEqual({
      is_helpful: true,
      comment: 'Clear.',
    });
    expect(await saveTaskFeedback(2, { is_helpful: false })).toEqual({ is_helpful: false, comment: null });
  });

  it('numbers reports, and a second report on a task keeps its number', async () => {
    const first = await reportProblem(2, { reason: 'wrong_information' });
    const other = await reportProblem(1, { reason: 'other', comment: ' Missing step ' });
    const again = await reportProblem(2, { reason: 'scam', comment: 'Fake link' });

    expect([first.id, other.id, again.id]).toEqual([1, 2, 1]);
    expect(other).toEqual({ id: 2, reason: 'other', comment: 'Missing step', status: 'open' });
    expect(again).toMatchObject({ reason: 'scam', comment: 'Fake link' });
    expect((await reportProblem(1, { reason: 'spam' })).id).toBe(2);
    expect((await reportProblem(99, { reason: 'spam' }).catch((e) => e.status))).toBe(404);
  });
});
