import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { getTask, updateTaskStatus } from './mockChecklistApi';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { canFinish, canReach, nextStep, PAUSED, validAnswers } from '../guides/flow';
import { SIN_GUIDE } from '../guides/sinGuide';
import { readStorage, writeStorage } from '../utils/storage';

/*
 * #23/#24 in-browser stand-in for the guide endpoints until the backend has guided applications
 * (GuidedApplication, GuideStep, StudentGuideProgress in the TechSpec). It enforces the rules the
 * server must: answers are only the guide's own choices (so a SIN can never be stored), a student
 * can only save a step their answers reach (no study permit never reaches the application step),
 * and finishing marks the task Applied through the normal status update. The documents checklist
 * uses the task's own document ticks (PATCH .../documents), so the guide stores no ticks.
 *
 * Planned contract (all 401 signed out, 404 when the task has no guide or isn't on the checklist):
 *   GET  /api/v1/checklist/tasks/{id}/guide        -> 200 { task_id, title, back_label,
 *                          finished_message, finished_title, finished_body, steps, progress }
 *   PUT  /api/v1/checklist/tasks/{id}/guide        { step, answers } -> 200 progress;
 *                                                    422 unknown answer, 409 step not reachable
 *   POST /api/v1/checklist/tasks/{id}/guide/finish -> 200 { status: "applied", unlocked }; 409
 * progress = { step, answers, status: not_started | in_progress | paused | completed }.
 * A pausing option's `pause.task` is the task it links to, as { id, title } (or null).
 */

const GUIDES_KEY = 'hfx.mock.guides';

// guided_applications.task_id on the backend; here the seeded SIN task (mockTaskLibrary id 1).
const GUIDES_BY_TASK = { 1: SIN_GUIDE };

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, GUIDES_KEY)) ?? {};
  } catch {
    return {};
  }
}

function emptyProgress(guide) {
  return { step: guide.steps[0].id, answers: {}, status: 'not_started' };
}

function loadProgress(email, taskId, guide) {
  return readAll()[email]?.[taskId] ?? emptyProgress(guide);
}

function storeProgress(email, taskId, progress) {
  const all = readAll();
  writeStorage(
    localStorage,
    GUIDES_KEY,
    JSON.stringify({ ...all, [email]: { ...all[email], [taskId]: progress } }),
  );
  return progress;
}

/** The task's guide, after the same sign-in and visibility checks as the task page. */
async function guideFor(taskId) {
  const task = await getTask(taskId);
  const guide = GUIDES_BY_TASK[taskId];
  if (!task.has_guide || !guide) throw new ApiError(404, 'This task has no guide');
  return { guide, email: currentSessionEmail() };
}

// A pause names its task by slug in the content; the response gives its id and title.
function linkedTask(slug) {
  const task = MOCK_TASK_LIBRARY.find((item) => item.slug === slug);
  return task ? { id: task.id, title: task.title } : null;
}

function withLinkedTasks(steps) {
  return steps.map((step) =>
    step.options
      ? {
          ...step,
          options: step.options.map((option) =>
            option.pause
              ? { ...option, pause: { ...option.pause, task: linkedTask(option.pause.task) } }
              : option,
          ),
        }
      : step,
  );
}

/**
 * `{ task_id, title, back_label, finished_message, finished_title, finished_body, steps,
 * progress }`; a guide nobody has started opens on its first step.
 */
export async function getGuide(taskId) {
  const { guide, email } = await guideFor(taskId);
  return {
    task_id: taskId,
    title: guide.title,
    back_label: guide.backLabel,
    finished_message: guide.finishedMessage,
    finished_title: guide.finishedTitle,
    finished_body: guide.finishedBody,
    steps: withLinkedTasks(guide.steps),
    progress: loadProgress(email, taskId, guide),
  };
}

/**
 * Saves where the student is and their answers so far. 422 for an answer the guide doesn't offer;
 * 409 for a step their answers don't reach.
 */
export async function saveProgress(taskId, { step, answers }) {
  const { guide, email } = await guideFor(taskId);
  if (!answers || typeof answers !== 'object' || !validAnswers(guide, answers)) {
    throw new ApiError(422, 'Invalid answer');
  }
  if (!canReach(guide, step, answers)) throw new ApiError(409, "That step isn't open yet");
  return storeProgress(email, taskId, {
    step,
    answers,
    status: nextStep(guide, step, answers) === PAUSED ? 'paused' : 'in_progress',
  });
}

/**
 * Finishes the guide: marks the task Applied (#24) and returns `{ status, unlocked }`, the tasks
 * that just unlocked (Open a bank account for SIN, #20). 409 unless the saved answers say the
 * student has a study permit and submitted the application.
 */
export async function finishGuide(taskId) {
  const { guide, email } = await guideFor(taskId);
  const progress = loadProgress(email, taskId, guide);
  if (!canFinish(guide, progress.answers)) {
    throw new ApiError(409, 'Finish the earlier steps first');
  }
  const { status, unlocked } = await updateTaskStatus(taskId, 'applied');
  storeProgress(email, taskId, { ...progress, status: 'completed' });
  return { status, unlocked };
}
