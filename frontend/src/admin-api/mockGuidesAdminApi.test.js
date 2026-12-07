import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn, logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { createGuide, getGuide, listGuides, updateGuide } from './mockGuidesAdminApi';

// #110/#23b (A9): the in-browser stand-in for /api/v1/admin/guides (contract in
// httpGuidesAdminApi.js), seeded with the SIN guide from backend/app/seed/data/guides.json.

const SOURCE = { label: 'Source', url: 'https://example.org', last_verified_at: '2026-11-01' };
const body = (steps) => ({
  title: 'Phone plan guide',
  back_label: 'Back to the task',
  finished_message: 'Done.',
  finished_title: 'Finished',
  finished_body: [],
  steps,
});
const ONE_STEP = [
  { id: 'about', type: 'info', title: 'About', body: [], source: SOURCE, finish: true },
];
// Tasks are the admin mock's (mockTasksAdminApi): 1 is Apply for a SIN, 3 Enrol in MSI.
const MSI = 3;

const asAdmin = () =>
  adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });

describe('mock admin guides API', () => {
  it('refuses a student with 403', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    await expect(listGuides()).rejects.toMatchObject({ status: 403 });
  });

  describe('as an admin', () => {
    beforeEach(asAdmin);

    it('lists the seeded SIN guide with its task and step count', async () => {
      const [sin] = await listGuides();
      expect(sin).toMatchObject({
        slug: 'sin',
        title: 'SIN guide',
        task: { id: 1, title: 'Apply for a SIN' },
        step_count: 6,
        is_active: true,
        version: 1,
      });
    });

    it('reads a guide with its steps, and 404s an unknown one', async () => {
      const [sin] = await listGuides();
      const guide = await getGuide(sin.id);
      expect(guide.steps.map((s) => s.id)).toEqual([
        'about',
        'study-permit',
        'method',
        'documents',
        'apply',
        'confirm',
      ]);
      await expect(getGuide(999)).rejects.toMatchObject({ status: 404 });
    });

    it('creates a guide for a task without one, named after the task', async () => {
      const created = await createGuide({ task_id: MSI, ...body(ONE_STEP) });

      expect(created).toMatchObject({ slug: 'enrol-in-msi', task: { id: MSI }, version: 1 });
      expect((await listGuides()).map((g) => g.title)).toEqual(['Phone plan guide', 'SIN guide']);
    });

    it('refuses a second guide for a task (409) and an unknown task (404)', async () => {
      await expect(createGuide({ task_id: 1, ...body(ONE_STEP) })).rejects.toMatchObject({
        status: 409,
      });
      await expect(createGuide({ task_id: 999, ...body(ONE_STEP) })).rejects.toMatchObject({
        status: 404,
      });
    });

    it('saves an edit, bumps the version and keeps the new order', async () => {
      const [sin] = await listGuides();
      const guide = await getGuide(sin.id);
      const steps = [guide.steps[1], guide.steps[0], ...guide.steps.slice(2)];

      const saved = await updateGuide(sin.id, { ...body(steps), title: 'SIN guide (edited)' });

      expect(saved.version).toBe(2);
      expect(saved.steps.slice(0, 2).map((s) => s.id)).toEqual(['study-permit', 'about']);
      expect((await getGuide(sin.id)).title).toBe('SIN guide (edited)');
    });

    it('refuses broken content with 422 naming the step, and changes nothing', async () => {
      const [sin] = await listGuides();
      const broken = [
        {
          id: 'a',
          type: 'question',
          title: 'Q',
          body: [],
          source: SOURCE,
          options: [
            { value: 'x', label: 'X', goTo: 'nowhere' },
            { value: 'y', label: 'Y' },
          ],
        },
        { id: 'b', type: 'info', title: 'B', body: [], source: SOURCE, finish: true },
      ];

      await expect(updateGuide(sin.id, body(broken))).rejects.toMatchObject({
        status: 422,
        message: expect.stringMatching(/step a/),
      });
      expect((await getGuide(sin.id)).version).toBe(1);
    });
  });
});
