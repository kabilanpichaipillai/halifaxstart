import { afterEach, describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from './mockOnboardingApi';
import {
  addMockPersonalTask,
  getChecklist,
  resetMockChecklist,
  setMockTaskLibrary,
  updatePersonalTaskStatus,
  updateTaskStatus,
} from './mockChecklistApi';
import { addDays } from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

const ARRIVAL = '2026-08-24';

async function signInOnboarded(answers = {}) {
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  await saveOnboardingAnswers(
    {
      school_id: 'DAL',
      program: null,
      arrival_date: ARRIVAL,
      home_country: 'IN',
      is_international: true,
      ...answers,
    },
    'international',
  );
  await completeOnboarding();
}

function libraryTask(overrides) {
  return {
    id: 1,
    slug: 'task',
    title: 'Task',
    short_description: '',
    category: 'settling_in',
    priority_group: 'do_soon',
    estimated_time_minutes: 30,
    is_international_only: false,
    school_ids: [],
    deadline_type: 'none',
    depends_on: [],
    ...overrides,
  };
}

const titles = (checklist) => checklist.tasks.map((task) => task.title);

afterEach(() => {
  resetMockChecklist();
});

describe('mock checklist API', () => {
  it('refuses when nobody is signed in', async () => {
    await expect(getChecklist()).rejects.toMatchObject({ status: 401 });
  });

  it('answers 409 until onboarding is finished', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await expect(getChecklist()).rejects.toMatchObject({ status: 409 });
  });

  it('works out due dates from the arrival date, matching the wireframe example', async () => {
    await signInOnboarded();
    const { tasks, display_name } = await getChecklist();
    const due = Object.fromEntries(tasks.map((task) => [task.title, task.due_date]));

    expect(display_name).toBeNull();
    expect(due['Get a Social Insurance Number (SIN)']).toBe('2026-08-31');
    expect(due['Get a Canadian phone plan']).toBe('2026-09-05');
    expect(due['Open a bank account']).toBe('2026-09-14');
    expect(due['Apply for MSI health coverage']).toBe('2026-09-24');
    expect(due['Pick up your U-Pass']).toBe('2026-09-30');
    expect(due['File your taxes']).toBe('2027-04-30');
    expect(due['Get a Halifax Public Libraries card']).toBeNull();
    expect(tasks.length).toBeGreaterThanOrEqual(15);
  });

  it("only lists tasks for the student's school and international status (#19)", async () => {
    setMockTaskLibrary([
      libraryTask({ id: 1, slug: 'all', title: 'Everyone' }),
      libraryTask({ id: 2, slug: 'intl', title: 'International only', is_international_only: true }),
      libraryTask({ id: 3, slug: 'smu', title: 'SMU only', school_ids: ['SMU'] }),
      libraryTask({ id: 4, slug: 'dal', title: 'DAL or SMU', school_ids: ['DAL', 'SMU'] }),
    ]);

    await signInOnboarded({ school_id: 'DAL', is_international: true });
    expect(titles(await getChecklist())).toEqual(['Everyone', 'International only', 'DAL or SMU']);

    await signInOnboarded({ school_id: 'SMU', is_international: false });
    expect(titles(await getChecklist())).toEqual(['Everyone', 'SMU only', 'DAL or SMU']);
  });

  it('locks a task until its prerequisite is Done or Applied, and reports the unlock', async () => {
    setMockTaskLibrary([
      libraryTask({ id: 1, slug: 'sin', title: 'Get a SIN' }),
      libraryTask({ id: 2, slug: 'bank', title: 'Open a bank account', depends_on: ['sin'] }),
    ]);
    await signInOnboarded();

    let bank = (await getChecklist()).tasks[1];
    expect(bank).toMatchObject({ locked: true, blocked_by: [{ id: 1, title: 'Get a SIN' }] });

    expect(await updateTaskStatus(1, 'applied')).toEqual({
      id: 1,
      status: 'applied',
      unlocked: [{ id: 2, title: 'Open a bank account' }],
    });
    bank = (await getChecklist()).tasks[1];
    expect(bank).toMatchObject({ locked: false, blocked_by: [] });

    // Undoing re-locks it, and isn't reported as an unlock.
    expect((await updateTaskStatus(1, 'not_started')).unlocked).toEqual([]);
    expect((await getChecklist()).tasks[1].locked).toBe(true);
  });

  it('ignores a prerequisite that does not apply to the student', async () => {
    setMockTaskLibrary([
      libraryTask({ id: 1, slug: 'sin', title: 'Get a SIN', is_international_only: true }),
      libraryTask({ id: 2, slug: 'bank', title: 'Open a bank account', depends_on: ['sin'] }),
    ]);
    await signInOnboarded({ is_international: false });

    expect((await getChecklist()).tasks).toMatchObject([{ title: 'Open a bank account', locked: false }]);
  });

  it('lets a locked task be marked done (the page shows the warning)', async () => {
    setMockTaskLibrary([
      libraryTask({ id: 1, slug: 'sin', title: 'Get a SIN' }),
      libraryTask({ id: 2, slug: 'bank', title: 'Open a bank account', depends_on: ['sin'] }),
    ]);
    await signInOnboarded();

    await updateTaskStatus(2, 'done');
    expect((await getChecklist()).tasks[1]).toMatchObject({ status: 'done', locked: true });
  });

  it('saves a status, and needs a signed-in student to change one', async () => {
    await signInOnboarded();
    await updateTaskStatus(1, 'done');
    expect((await getChecklist()).tasks[0].status).toBe('done');

    await logOut();
    await expect(updateTaskStatus(1, 'done')).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a bad status (422) and a task that does not apply (404)', async () => {
    setMockTaskLibrary([
      libraryTask({ id: 1, slug: 'a', title: 'A' }),
      libraryTask({ id: 2, slug: 'b', title: 'SMU only', school_ids: ['SMU'] }),
    ]);
    await signInOnboarded({ school_id: 'DAL' });

    await expect(updateTaskStatus(1, 'finished')).rejects.toMatchObject({ status: 422 });
    await expect(updateTaskStatus(2, 'done')).rejects.toMatchObject({ status: 404 });
    await expect(updateTaskStatus(99, 'done')).rejects.toMatchObject({ status: 404 });
  });

  it('lists personal tasks after library tasks, grouped by their date (#21)', async () => {
    setMockTaskLibrary([libraryTask({ id: 1, slug: 'a', title: 'A' })]);
    await signInOnboarded();
    const today = todayInHalifax();
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Soon', due_date: addDays(today, 30) });
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Far', due_date: addDays(today, 31) });
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Undated' });

    const { tasks } = await getChecklist();
    expect(tasks.map(({ title, is_personal, priority_group, estimated_time_minutes }) => ({
      title,
      is_personal,
      priority_group,
      estimated_time_minutes,
    }))).toEqual([
      { title: 'A', is_personal: false, priority_group: 'do_soon', estimated_time_minutes: 30 },
      { title: 'Soon', is_personal: true, priority_group: 'do_soon', estimated_time_minutes: null },
      { title: 'Far', is_personal: true, priority_group: 'later', estimated_time_minutes: null },
      { title: 'Undated', is_personal: true, priority_group: 'later', estimated_time_minutes: null },
    ]);
  });

  it('updates a personal task only for its owner', async () => {
    await signInOnboarded();
    const boots = addMockPersonalTask(SEEDED_EMAIL, { title: 'Buy winter boots' });

    expect(await updatePersonalTaskStatus(boots.id, 'done')).toEqual({
      id: boots.id,
      status: 'done',
      unlocked: [],
    });
    expect((await getChecklist()).tasks.at(-1)).toMatchObject({ title: 'Buy winter boots', status: 'done' });

    addMockPersonalTask('someone.else@dal.ca', { title: 'Not yours' });
    expect(titles(await getChecklist())).not.toContain('Not yours');
    await expect(updatePersonalTaskStatus(99, 'done')).rejects.toMatchObject({ status: 404 });
  });
});
