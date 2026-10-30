import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { getTask, updateTaskStatus } from './mockChecklistApi';
import { canReach, nextStep, PAUSED, validAnswers, visibleItems } from '../guides/flow';
import { SIN_GUIDE } from '../guides/sinGuide';
import { readStorage, writeStorage } from '../utils/storage';

/*
 * #23/#24 in-browser stand-in for the guide endpoints until the backend has guided applications
 * (GuidedApplication, GuideStep, StudentGuideProgress in the TechSpec). It enforces the rules the
 * server must: answers are only the guide's own choices (so a SIN can never be stored), a student
 * can only save a step their answers reach (no study permit never reaches the application step),
 * and finishing marks the task Applied through the normal status update.
 *
 * Planned contract (all 401 signed out, 404 when the task has no guide or isn't on the checklist):
 *   GET   /api/v1/checklist/tasks/{id}/guide        -> 200 { task_id, title, finished_message,
 *                                                              steps, progress }
 *   PUT   /api/v1/checklist/tasks/{id}/guide        { step, answers } -> 200 progress;
 *                                                     422 unknown answer, 409 step not reachable
 *   PATCH /api/v1/checklist/tasks/{id}/guide/items  { item, ticked } -> 200 progress; 422
 *   POST  /api/v1/checklist/tasks/{id}/guide/finish -> 200 { status: "applied", unlocked }; 409
 * progress = { step, answers, ticked, status: not_started | in_progress | paused | completed }.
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
  return { step: guide.steps[0].id, answers: {}, ticked: [], status: 'not_started' };
}

function loadProgress(email, taskId, guide) {
  return readAll()[email]?.[taskId] ?? emptyProgress(guide);
}

function saveProgressFor(email, taskId, progress) {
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

const lastStep = (guide) => guide.steps.at(-1).id;
const checklistStep = (guide) => guide.steps.find((step) => step.type === 'checklist');

// Ticks for items the new answers no longer show (e.g. digital copies on the in-person path) go.
function keepVisibleTicks(guide, ticked, answers) {
  const step = checklistStep(guide);
  const visible = step ? visibleItems(step, answers).map((item) => item.id) : [];
  return ticked.filter((item) => visible.includes(item));
}

/**
 * `{ task_id, title, finished_message, steps, progress }`; a guide nobody has started opens on its
 * first step.
 */
export async function getGuide(taskId) {
  const { guide, email } = await guideFor(taskId);
  return {
    task_id: taskId,
    title: guide.title,
    finished_message: guide.finishedMessage,
    steps: guide.steps,
    progress: loadProgress(email, taskId, guide),
  };
}

/**
 * Saves where the student is and their answers so far. 422 for an answer the guide doesn't offer;
 * 409 for a step their answers don't reach, or the last step (only finishGuide gets there).
 */
export async function saveProgress(taskId, { step, answers }) {
  const { guide, email } = await guideFor(taskId);
  if (!answers || typeof answers !== 'object' || !validAnswers(guide, answers)) {
    throw new ApiError(422, 'Invalid answer');
  }
  if (step === lastStep(guide) || !canReach(guide, step, answers)) {
    throw new ApiError(409, "That step isn't open yet");
  }
  const previous = loadProgress(email, taskId, guide);
  return saveProgressFor(email, taskId, {
    step,
    answers,
    ticked: keepVisibleTicks(guide, previous.ticked, answers),
    status: nextStep(guide, step, answers) === PAUSED ? 'paused' : 'in_progress',
  });
}

/** Ticks a checklist item on or off. 422 for an item that isn't on this student's path. */
export async function tickItem(taskId, item, ticked) {
  const { guide, email } = await guideFor(taskId);
  const progress = loadProgress(email, taskId, guide);
  const step = checklistStep(guide);
  const onPath = step && visibleItems(step, progress.answers).some(({ id }) => id === item);
  if (typeof ticked !== 'boolean' || !onPath) throw new ApiError(422, 'Invalid item');
  const others = progress.ticked.filter((id) => id !== item);
  return saveProgressFor(email, taskId, {
    ...progress,
    ticked: ticked ? [...others, item] : others,
  });
}

/**
 * Finishes the guide: marks the task Applied (#24) and returns `{ status, unlocked }`, the tasks
 * that just unlocked (Open a bank account for SIN, #20). 409 unless the answers reach the end.
 */
export async function finishGuide(taskId) {
  const { guide, email } = await guideFor(taskId);
  const progress = loadProgress(email, taskId, guide);
  if (!canReach(guide, lastStep(guide), progress.answers)) {
    throw new ApiError(409, 'Finish the earlier steps first');
  }
  const { status, unlocked } = await updateTaskStatus(taskId, 'applied');
  saveProgressFor(email, taskId, { ...progress, step: lastStep(guide), status: 'completed' });
  return { status, unlocked };
}
