import { vi } from 'vitest';
import seededGuides from '../../../backend/app/seed/data/guides.json';
import { updateTaskStatus } from '../api/mockChecklistApi';
import { MOCK_TASK_LIBRARY } from '../api/mockTaskLibrary';
import { nextStep, PAUSED } from '../guides/flow';

/*
 * Tests only: stands in for the #23 guide endpoints (httpGuideApi.js) by answering fetch, so page
 * tests run through the real HTTP client with the real seeded content
 * (backend/app/seed/data/guides.json). The app itself has no guide mock. The server's rules
 * (422 / 409) are tested on the backend; this only saves progress and finishes, marking the task
 * Applied on the mock checklist the other pages use in tests.
 *
 * setup.js restores fetch after every test (vi.restoreAllMocks).
 */

const sinGuide = seededGuides.find((guide) => guide.slug === 'sin');

// The seeded SIN task in the mock checklist the tests sign in to.
const SIN_TASK_ID = 1;
const GUIDE_PATH = `/api/v1/checklist/tasks/${SIN_TASK_ID}/guide`;
// What the API sends for a variant field the content leaves out.
const EMPTY_VARIANT = { title: null, body: null, link: null, showsPlace: null };

function linkedTask(slug) {
  const task = MOCK_TASK_LIBRARY.find((item) => item.slug === slug);
  return task ? { id: task.id, title: task.title } : null;
}

// The step as GET .../guide sends it: defaults filled in, a pause's task as {id, title}.
function stepOut(step) {
  const out = { showsPlace: false, finish: false, requireAll: false, ...step };
  if (step.options) {
    out.options = step.options.map((option) =>
      option.pause
        ? { ...option, pause: { ...option.pause, task: linkedTask(option.pause.task) } }
        : option,
    );
  }
  if (step.variants) {
    out.variants = Object.fromEntries(
      Object.entries(step.variants).map(([answer, v]) => [answer, { ...EMPTY_VARIANT, ...v }]),
    );
  }
  return out;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Answers the guide endpoints for the SIN task until the test ends; anything else is a 404.
 * `stepChanges` overrides fields of seeded steps by id, e.g. `{ documents: { requireAll: true } }`,
 * so a test can try content the SIN guide doesn't use.
 */
export function installFakeGuideBackend(stepChanges = {}) {
  const steps = sinGuide.steps.map((step) => ({ ...step, ...stepChanges[step.id] }));
  const guide = { ...sinGuide, steps: steps.map(stepOut) };
  let progress = { step: guide.steps[0].id, answers: {}, status: 'not_started' };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (path, { method, body } = {}) => {
    if (path === GUIDE_PATH && method === 'GET') {
      const { title, back_label, finished_message, finished_title, finished_body, steps } = guide;
      const content = { title, back_label, finished_message, finished_title, finished_body, steps };
      return json({ task_id: SIN_TASK_ID, ...content, progress });
    }
    if (path === GUIDE_PATH && method === 'PUT') {
      const { step, answers } = JSON.parse(body);
      const paused = nextStep(guide, step, answers) === PAUSED;
      progress = { step, answers, status: paused ? 'paused' : 'in_progress' };
      return json(progress);
    }
    if (path === `${GUIDE_PATH}/finish` && method === 'POST') {
      const { status, unlocked } = await updateTaskStatus(SIN_TASK_ID, 'applied');
      progress = { ...progress, status: 'completed' };
      return json({ id: SIN_TASK_ID, status, unlocked });
    }
    return json({ detail: 'Not found' }, 404);
  });
  return { progress: () => progress };
}
