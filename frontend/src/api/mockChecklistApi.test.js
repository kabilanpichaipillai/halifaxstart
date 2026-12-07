import { afterEach, describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from './mockAuthApi';
import { completeOnboarding, saveOnboardingAnswers } from './mockOnboardingApi';
import {
  addMockPersonalTask,
  addPersonalTask,
  deletePersonalTask,
  getChecklist,
  getPersonalTask,
  getTask,
  getTaskFeedback,
  getVisitPack,
  mockPersonalTaskNotes,
  reportProblem,
  resetMockChecklist,
  saveTaskFeedback,
  setDocumentTick,
  setMockTaskLibrary,
  updatePersonalTask,
  updatePersonalTaskStatus,
  updateTaskStatus,
} from './mockChecklistApi';
import { MOCK_PLACES } from './mockPlaces';
import { saveAddress } from './mockAddressApi';
import { addDays } from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

const ARRIVAL = '2026-08-24';
const OTHER_EMAIL = 'other.student@dal.ca';
const OTHER_PASSWORD = 'abcd1234';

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
      libraryTask({ id: 1, slug: 'sin', title: 'Get a SIN', details: { is_application: true } }),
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

  it('lists personal tasks after library tasks, all in Do soon whatever their date (#21)', async () => {
    setMockTaskLibrary([libraryTask({ id: 1, slug: 'a', title: 'A', priority_group: 'explore' })]);
    await signInOnboarded();
    const today = todayInHalifax();
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Soon', due_date: addDays(today, 30) });
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Far', due_date: addDays(today, 90) });
    addMockPersonalTask(SEEDED_EMAIL, { title: 'Undated' });

    const { tasks } = await getChecklist();
    expect(tasks.map(({ title, is_personal, priority_group, estimated_time_minutes }) => ({
      title,
      is_personal,
      priority_group,
      estimated_time_minutes,
    }))).toEqual([
      { title: 'A', is_personal: false, priority_group: 'explore', estimated_time_minutes: 30 },
      { title: 'Soon', is_personal: true, priority_group: 'do_soon', estimated_time_minutes: null },
      { title: 'Far', is_personal: true, priority_group: 'do_soon', estimated_time_minutes: null },
      { title: 'Undated', is_personal: true, priority_group: 'do_soon', estimated_time_minutes: null },
    ]);
  });

  describe('addPersonalTask (#21 Add a task)', () => {
    it('saves the task and returns it the way the checklist shows it', async () => {
      await signInOnboarded();

      const added = await addPersonalTask({
        title: '  Buy winter boots ',
        due_date: '2026-11-15',
        notes: 'Size 9',
      });

      expect(added).toEqual({
        id: 1,
        title: 'Buy winter boots',
        short_description: '',
        category: 'personal',
        priority_group: 'do_soon',
        estimated_time_minutes: null,
        is_personal: true,
        due_date: '2026-11-15',
        status: 'not_started',
        locked: false,
        blocked_by: [],
      });
      expect((await getChecklist()).tasks.at(-1)).toEqual(added);
      expect(mockPersonalTaskNotes(SEEDED_EMAIL, added.id)).toBe('Size 9');
    });

    it('needs only a title', async () => {
      await signInOnboarded();
      const added = await addPersonalTask({ title: 'Call home' });
      expect(added).toMatchObject({ title: 'Call home', due_date: null });
      expect(mockPersonalTaskNotes(SEEDED_EMAIL, added.id)).toBe('');
    });

    it('gives each task its own id', async () => {
      await signInOnboarded();
      const first = await addPersonalTask({ title: 'One' });
      const second = await addPersonalTask({ title: 'Two' });
      expect(second.id).not.toBe(first.id);
    });

    it('rejects a missing title, a bad date and over-long text (422)', async () => {
      await signInOnboarded();
      const bad = [
        { title: '   ' },
        { title: 'a'.repeat(256) },
        { title: 'A', due_date: '15/11/2026' },
        { title: 'A', notes: 'n'.repeat(1001) },
      ];
      for (const task of bad) {
        await expect(addPersonalTask(task)).rejects.toMatchObject({ status: 422 });
      }
      expect((await getChecklist()).tasks.filter((task) => task.is_personal)).toEqual([]);
    });

    it('needs a signed-in student (401)', async () => {
      await expect(addPersonalTask({ title: 'A' })).rejects.toMatchObject({ status: 401 });
    });

    it('keeps the task private to the student who added it', async () => {
      await signInOnboarded();
      await addPersonalTask({ title: 'My secret errand' });
      await logOut();

      await signUp({ email: OTHER_EMAIL, password: OTHER_PASSWORD });
      await saveOnboardingAnswers(
        {
          school_id: 'DAL',
          program: null,
          arrival_date: ARRIVAL,
          home_country: 'IN',
          is_international: true,
        },
        'international',
      );
      await completeOnboarding();
      expect(titles(await getChecklist())).not.toContain('My secret errand');

      // Still there for its owner after logging back in.
      await logOut();
      await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
      expect(titles(await getChecklist())).toContain('My secret errand');
    });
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

  describe('getPersonalTask (#21 personal task page)', () => {
    it('returns the title, due date, notes and status', async () => {
      await signInOnboarded();
      const added = await addPersonalTask({
        title: 'Buy winter boots',
        due_date: '2026-11-15',
        notes: 'Check the student union sale first.',
      });

      expect(await getPersonalTask(added.id)).toEqual({
        id: added.id,
        title: 'Buy winter boots',
        due_date: '2026-11-15',
        notes: 'Check the student union sale first.',
        status: 'not_started',
      });
    });

    it('shows the latest status', async () => {
      await signInOnboarded();
      const added = await addPersonalTask({ title: 'Call home' });
      await updatePersonalTaskStatus(added.id, 'in_progress');

      expect((await getPersonalTask(added.id)).status).toBe('in_progress');
    });

    it('answers 404 for a task that does not exist', async () => {
      await signInOnboarded();
      await expect(getPersonalTask(42)).rejects.toMatchObject({ status: 404 });
    });

    it("answers the same 404 for another student's task", async () => {
      await signInOnboarded();
      const mine = await addPersonalTask({ title: 'My secret errand' });
      await logOut();
      await signUp({ email: OTHER_EMAIL, password: OTHER_PASSWORD });

      const error = await getPersonalTask(mine.id).catch((e) => e);
      expect(error).toMatchObject({ status: 404, message: 'Task not found' });
    });

    it('needs a signed-in student (401)', async () => {
      await expect(getPersonalTask(1)).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('Applied only on application tasks (#21)', () => {
    it('accepts Applied on an application task', async () => {
      setMockTaskLibrary([
        libraryTask({ id: 1, slug: 'msi', title: 'Apply for MSI', details: { is_application: true } }),
      ]);
      await signInOnboarded();

      await expect(updateTaskStatus(1, 'applied')).resolves.toMatchObject({ status: 'applied' });
      expect((await getChecklist()).tasks[0].status).toBe('applied');
    });

    it('refuses Applied (422) on a task that is not an application, and saves nothing', async () => {
      setMockTaskLibrary([libraryTask({ id: 1, slug: 'phone', title: 'Get a phone plan' })]);
      await signInOnboarded();

      await expect(updateTaskStatus(1, 'applied')).rejects.toMatchObject({ status: 422 });
      expect((await getChecklist()).tasks[0].status).toBe('not_started');
      await expect(updateTaskStatus(1, 'in_progress')).resolves.toMatchObject({
        status: 'in_progress',
      });
    });

    it('refuses Applied on a personal task', async () => {
      await signInOnboarded();
      const boots = await addPersonalTask({ title: 'Buy winter boots' });

      await expect(updatePersonalTaskStatus(boots.id, 'applied')).rejects.toMatchObject({
        status: 422,
      });
    });
  });

  describe('getTask (#18 task page)', () => {
    it('returns the checklist fields plus the page content and the linked Place', async () => {
      await signInOnboarded();

      const sin = await getTask(1);

      expect(sin).toMatchObject({
        id: 1,
        title: 'Get a Social Insurance Number (SIN)',
        is_personal: false,
        due_date: '2026-08-31',
        status: 'not_started',
        locked: false,
        is_application: true,
        has_guide: true,
        required_documents: ['Passport', 'Study permit', 'Proof of address in Canada'],
        source_url: 'https://example.org/sin',
        last_verified_at: '2026-10-01',
      });
      expect(sin.full_description).toMatch(/Service Canada Centre/);
      expect(sin.official_links).toEqual([
        { label: 'Social Insurance Number: apply', url: 'https://example.org/sin' },
      ]);
      expect(sin.place).toEqual(MOCK_PLACES['service-canada-halifax']);
    });

    it('fills in sensible defaults for a task without page content', async () => {
      setMockTaskLibrary([libraryTask({ slug: 'bare', short_description: 'Just this.' })]);
      await signInOnboarded();

      expect(await getTask(1)).toMatchObject({
        full_description: 'Just this.',
        required_documents: [],
        official_links: [],
        source_url: null,
        last_verified_at: null,
        is_application: false,
        has_guide: false,
        place: null,
      });
    });

    it('includes the latest status and which prerequisites block it', async () => {
      setMockTaskLibrary([
        libraryTask({ id: 1, slug: 'sin', title: 'Get a SIN' }),
        libraryTask({ id: 2, slug: 'bank', title: 'Open a bank account', depends_on: ['sin'] }),
      ]);
      await signInOnboarded();
      await updateTaskStatus(2, 'in_progress');

      expect(await getTask(2)).toMatchObject({
        status: 'in_progress',
        locked: true,
        blocked_by: [{ id: 1, title: 'Get a SIN' }],
      });
    });

    it("answers 404 for a task that doesn't exist or doesn't apply (#19)", async () => {
      setMockTaskLibrary([libraryTask({ id: 1, slug: 'smu', title: 'SMU only', school_ids: ['SMU'] })]);
      await signInOnboarded({ school_id: 'DAL' });

      await expect(getTask(1)).rejects.toMatchObject({ status: 404 });
      await expect(getTask(99)).rejects.toMatchObject({ status: 404 });
    });

    it('answers 409 before onboarding and 401 when signed out', async () => {
      await expect(getTask(1)).rejects.toMatchObject({ status: 401 });
      await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
      await expect(getTask(1)).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('updatePersonalTask and deletePersonalTask (#21 Edit and Delete)', () => {
    it('saves the new title, date and notes, and keeps the status', async () => {
      await signInOnboarded();
      const boots = await addPersonalTask({ title: 'Buy boots', notes: 'Size 9' });
      await updatePersonalTaskStatus(boots.id, 'in_progress');

      const saved = await updatePersonalTask(boots.id, {
        title: '  Buy winter boots ',
        due_date: '2026-11-15',
        notes: 'Size 10',
      });

      const expected = {
        id: boots.id,
        title: 'Buy winter boots',
        due_date: '2026-11-15',
        notes: 'Size 10',
        status: 'in_progress',
      };
      expect(saved).toEqual(expected);
      expect(await getPersonalTask(boots.id)).toEqual(expected);
      expect(titles(await getChecklist())).toContain('Buy winter boots');
    });

    it('can clear the date and notes', async () => {
      await signInOnboarded();
      const boots = await addPersonalTask({ title: 'Boots', due_date: '2026-11-15', notes: 'x' });

      await updatePersonalTask(boots.id, { title: 'Boots', due_date: null, notes: '' });

      expect(await getPersonalTask(boots.id)).toMatchObject({ due_date: null, notes: '' });
    });

    it('answers 422 for a bad edit and changes nothing', async () => {
      await signInOnboarded();
      const boots = await addPersonalTask({ title: 'Boots' });

      await expect(updatePersonalTask(boots.id, { title: '  ' })).rejects.toMatchObject({
        status: 422,
      });
      await expect(
        updatePersonalTask(boots.id, { title: 'Boots', due_date: '15/11/2026' }),
      ).rejects.toMatchObject({ status: 422 });
      expect((await getPersonalTask(boots.id)).title).toBe('Boots');
    });

    it('deletes the task for good', async () => {
      await signInOnboarded();
      const boots = await addPersonalTask({ title: 'Buy winter boots' });
      const rent = await addPersonalTask({ title: 'Pay rent' });

      await deletePersonalTask(boots.id);

      await expect(getPersonalTask(boots.id)).rejects.toMatchObject({ status: 404 });
      expect(titles(await getChecklist())).not.toContain('Buy winter boots');
      expect(titles(await getChecklist())).toContain('Pay rent');
      // Ids aren't reused, so an old link never opens a different task.
      expect((await addPersonalTask({ title: 'New' })).id).toBe(rent.id + 1);
    });

    it("answers 404 for a missing task or another student's, without changing it", async () => {
      await signInOnboarded();
      const mine = await addPersonalTask({ title: 'My secret errand' });
      await logOut();
      await signUp({ email: OTHER_EMAIL, password: OTHER_PASSWORD });

      await expect(updatePersonalTask(mine.id, { title: 'Hacked' })).rejects.toMatchObject({
        status: 404,
      });
      await expect(deletePersonalTask(mine.id)).rejects.toMatchObject({ status: 404 });
      await expect(deletePersonalTask(99)).rejects.toMatchObject({ status: 404 });

      await logOut();
      await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
      expect((await getPersonalTask(mine.id)).title).toBe('My secret errand');
    });

    it('answers 401 when signed out', async () => {
      await expect(updatePersonalTask(1, { title: 'A' })).rejects.toMatchObject({ status: 401 });
      await expect(deletePersonalTask(1)).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('setDocumentTick (#18 documents can be ticked off)', () => {
    const DOCS_TASK = libraryTask({
      id: 1,
      slug: 'docs',
      details: { required_documents: ['Passport', 'Study permit', 'Proof of address'] },
    });

    it('starts with nothing ticked', async () => {
      setMockTaskLibrary([DOCS_TASK]);
      await signInOnboarded();

      expect((await getTask(1)).ticked_documents).toEqual([]);
    });

    it('saves ticks and unticks, in the order of the task list', async () => {
      setMockTaskLibrary([DOCS_TASK]);
      await signInOnboarded();

      await setDocumentTick(1, 'Proof of address', true);
      await setDocumentTick(1, 'Passport', true);
      await setDocumentTick(1, 'Passport', true);
      expect(await setDocumentTick(1, 'Study permit', false)).toEqual({
        id: 1,
        ticked_documents: ['Passport', 'Proof of address'],
      });
      await setDocumentTick(1, 'Proof of address', false);

      expect((await getTask(1)).ticked_documents).toEqual(['Passport']);
    });

    it('keeps ticks after logging out, and keeps them per student', async () => {
      setMockTaskLibrary([DOCS_TASK]);
      await signInOnboarded();
      await setDocumentTick(1, 'Passport', true);
      await logOut();

      await signUp({ email: OTHER_EMAIL, password: OTHER_PASSWORD });
      await saveOnboardingAnswers(
        {
          school_id: 'DAL',
          program: null,
          arrival_date: ARRIVAL,
          home_country: 'IN',
          is_international: true,
        },
        'international',
      );
      await completeOnboarding();
      expect((await getTask(1)).ticked_documents).toEqual([]);

      await logOut();
      await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
      expect((await getTask(1)).ticked_documents).toEqual(['Passport']);
    });

    it('forgets a tick on a document the task no longer lists', async () => {
      setMockTaskLibrary([DOCS_TASK]);
      await signInOnboarded();
      await setDocumentTick(1, 'Study permit', true);

      setMockTaskLibrary([
        { ...DOCS_TASK, details: { required_documents: ['Passport', 'Proof of address'] } },
      ]);

      expect((await getTask(1)).ticked_documents).toEqual([]);
    });

    it("answers 422 for a document that isn't on the task or a tick that isn't true/false", async () => {
      setMockTaskLibrary([DOCS_TASK]);
      await signInOnboarded();

      await expect(setDocumentTick(1, 'Birth certificate', true)).rejects.toMatchObject({
        status: 422,
      });
      await expect(setDocumentTick(1, 'Passport', 'yes')).rejects.toMatchObject({ status: 422 });
      expect((await getTask(1)).ticked_documents).toEqual([]);
    });

    it("answers 404 for a task that doesn't apply and 401 when signed out", async () => {
      setMockTaskLibrary([{ ...DOCS_TASK, school_ids: ['SMU'] }]);
      await expect(setDocumentTick(1, 'Passport', true)).rejects.toMatchObject({ status: 401 });
      await signInOnboarded({ school_id: 'DAL' });

      await expect(setDocumentTick(1, 'Passport', true)).rejects.toMatchObject({ status: 404 });
    });
  });
});

describe('mock task feedback (#59)', () => {
  const TASK = libraryTask({ id: 1, slug: 'phone', title: 'Get a phone plan' });

  it('has no answer until the student gives one', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    expect(await getTaskFeedback(1)).toEqual({ is_helpful: null, comment: null });
  });

  it('saves the thumb and comment, and gives them back next time', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    expect(await saveTaskFeedback(1, { is_helpful: true, comment: 'Clear steps' })).toEqual({
      is_helpful: true,
      comment: 'Clear steps',
    });
    expect(await getTaskFeedback(1)).toEqual({ is_helpful: true, comment: 'Clear steps' });
  });

  it('replaces the earlier answer (one per student per task)', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();
    await saveTaskFeedback(1, { is_helpful: true, comment: 'Clear steps' });

    await saveTaskFeedback(1, { is_helpful: false });

    expect(await getTaskFeedback(1)).toEqual({ is_helpful: false, comment: null });
  });

  it('trims the comment, and a blank one is no comment', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    expect((await saveTaskFeedback(1, { is_helpful: true, comment: '  ok  ' })).comment).toBe('ok');
    expect((await saveTaskFeedback(1, { is_helpful: true, comment: '   ' })).comment).toBeNull();
  });

  it.each([
    [499, true],
    [500, true],
    [501, false],
  ])('a %i-character comment is accepted: %s', async (length, accepted) => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();
    const saving = saveTaskFeedback(1, { is_helpful: true, comment: 'a'.repeat(length) });

    if (accepted) await expect(saving).resolves.toMatchObject({ is_helpful: true });
    else await expect(saving).rejects.toMatchObject({ status: 422 });
  });

  it('refuses a comment holding a SIN and stores nothing', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    await expect(
      saveTaskFeedback(1, { is_helpful: false, comment: 'My SIN is 123 456 789' }),
    ).rejects.toMatchObject({ status: 422 });
    expect(await getTaskFeedback(1)).toEqual({ is_helpful: null, comment: null });
  });

  it('needs a true/false thumb', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    await expect(saveTaskFeedback(1, { is_helpful: 'yes' })).rejects.toMatchObject({
      status: 422,
    });
    await expect(saveTaskFeedback(1, { comment: 'No thumb' })).rejects.toMatchObject({
      status: 422,
    });
  });

  it("answers 404 for a task that doesn't apply and 401 when signed out", async () => {
    setMockTaskLibrary([{ ...TASK, school_ids: ['SMU'] }]);
    await expect(getTaskFeedback(1)).rejects.toMatchObject({ status: 401 });
    await signInOnboarded({ school_id: 'DAL' });

    await expect(getTaskFeedback(1)).rejects.toMatchObject({ status: 404 });
    await expect(saveTaskFeedback(1, { is_helpful: true })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps each student's answer to themselves", async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();
    await saveTaskFeedback(1, { is_helpful: true, comment: 'Mine' });
    await logOut();

    await signUp({ email: OTHER_EMAIL, password: OTHER_PASSWORD });
    await saveOnboardingAnswers(
      {
        school_id: 'DAL',
        program: null,
        arrival_date: ARRIVAL,
        home_country: 'IN',
        is_international: true,
      },
      'international',
    );
    await completeOnboarding();

    expect(await getTaskFeedback(1)).toEqual({ is_helpful: null, comment: null });
  });
});

describe('mock report a problem (#111)', () => {
  const TASK = libraryTask({ id: 1, slug: 'phone', title: 'Get a phone plan' });

  it('opens a report with the reason and trimmed comment', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    expect(await reportProblem(1, { reason: 'wrong_information', comment: '  Closed now  ' })).toEqual(
      { id: 1, reason: 'wrong_information', comment: 'Closed now', status: 'open' },
    );
  });

  it('a second report on the same task updates the first', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();
    const first = await reportProblem(1, { reason: 'spam' });

    const second = await reportProblem(1, { reason: 'scam', comment: 'Asks for money' });

    expect(second).toEqual({ id: first.id, reason: 'scam', comment: 'Asks for money', status: 'open' });
  });

  it.each(['wrong_information', 'scam', 'spam', 'harassment'])(
    'needs no comment for %s',
    async (reason) => {
      setMockTaskLibrary([TASK]);
      await signInOnboarded();

      expect(await reportProblem(1, { reason })).toMatchObject({ reason, comment: null });
    },
  );

  it.each([null, '', '   '])('refuses Other with the comment %j', async (comment) => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    await expect(reportProblem(1, { reason: 'other', comment })).rejects.toMatchObject({
      status: 422,
    });
  });

  it.each([
    [1000, true],
    [1001, false],
  ])('a %i-character comment is accepted: %s', async (length, accepted) => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();
    const sending = reportProblem(1, { reason: 'other', comment: 'a'.repeat(length) });

    if (accepted) await expect(sending).resolves.toMatchObject({ status: 'open' });
    else await expect(sending).rejects.toMatchObject({ status: 422 });
  });

  it('refuses an unknown reason and a comment holding a SIN', async () => {
    setMockTaskLibrary([TASK]);
    await signInOnboarded();

    await expect(reportProblem(1, { reason: 'boring' })).rejects.toMatchObject({ status: 422 });
    await expect(
      reportProblem(1, { reason: 'other', comment: 'My SIN is 123 456 789' }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it("answers 404 for a task that doesn't apply and 401 when signed out", async () => {
    setMockTaskLibrary([{ ...TASK, school_ids: ['SMU'] }]);
    await expect(reportProblem(1, { reason: 'spam' })).rejects.toMatchObject({ status: 401 });
    await signInOnboarded({ school_id: 'DAL' });

    await expect(reportProblem(1, { reason: 'spam' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('mock visit pack (#55)', () => {
  const SIN = libraryTask({
    id: 1,
    slug: 'sin',
    title: 'Get a SIN',
    details: {
      required_documents: ['Passport', 'Study permit'],
      source_url: 'https://example.org/sin-source',
      place: 'service-canada-halifax',
    },
  });
  const PHONE = libraryTask({ id: 2, slug: 'phone', title: 'Get a phone plan' });
  const TODAY = '2026-12-24';

  it("gives the office, documents with this student's ticks, today and tomorrow", async () => {
    setMockTaskLibrary([SIN, PHONE]);
    await signInOnboarded();
    await setDocumentTick(1, 'Passport', true);

    const pack = await getVisitPack(1, TODAY);

    expect(pack).toMatchObject({
      task_id: 1,
      title: 'Get a SIN',
      required_documents: ['Passport', 'Study permit'],
      ticked_documents: ['Passport'],
      official_url: 'https://example.org/sin-source',
      today: { date: '2026-12-24', periods: [{ opens: '08:30', closes: '16:00' }], holiday: null },
      tomorrow: { date: '2026-12-25', periods: [], holiday: 'Christmas Day' },
    });
    expect(pack.place).toMatchObject({
      id: 'service-canada-halifax',
      name: MOCK_PLACES['service-canada-halifax'].name,
      address: MOCK_PLACES['service-canada-halifax'].address,
    });
  });

  it("starts directions from the student's campus", async () => {
    setMockTaskLibrary([SIN]);
    await signInOnboarded({ school_id: 'SMU' });

    expect((await getVisitPack(1, TODAY)).directions).toEqual({
      origin: "Saint Mary's University, Halifax",
      from_campus: true,
      destination: MOCK_PLACES['service-canada-halifax'].address,
    });
  });

  it('starts directions from the saved address instead (#15)', async () => {
    setMockTaskLibrary([SIN]);
    await signInOnboarded({ school_id: 'SMU' });
    await saveAddress('1234 Barrington Street, Halifax, NS B3J 1Y9');

    expect((await getVisitPack(1, TODAY)).directions).toEqual({
      origin: '1234 Barrington Street, Halifax, NS B3J 1Y9',
      from_campus: false,
      destination: MOCK_PLACES['service-canada-halifax'].address,
    });
  });

  it('has no starting point for a school we do not list (Other)', async () => {
    setMockTaskLibrary([SIN]);
    await signInOnboarded({ school_id: 'OTHER' });

    expect((await getVisitPack(1, TODAY)).directions).toMatchObject({
      origin: null,
      from_campus: false,
    });
  });

  it("answers 404 for a task with no office or one that doesn't apply", async () => {
    setMockTaskLibrary([SIN, PHONE, { ...SIN, id: 3, slug: 'smu-sin', school_ids: ['SMU'] }]);
    await signInOnboarded({ school_id: 'DAL' });

    await expect(getVisitPack(2, TODAY)).rejects.toMatchObject({ status: 404 });
    await expect(getVisitPack(3, TODAY)).rejects.toMatchObject({ status: 404 });
  });
});
