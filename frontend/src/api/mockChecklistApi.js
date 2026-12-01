import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { getOnboarding, SEEDED_SCHOOLS } from './mockOnboardingApi';
import { MOCK_TASK_DETAILS, MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { MOCK_PLACES } from './mockPlaces';
import { getAddress } from './mockAddressApi';
import { dayHours } from '../checklist/visit';
import { todayInHalifax } from '../utils/dates';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { addDays, isFinished, STATUSES } from '../checklist/rules';
import { NOTES_MAX_LENGTH, TITLE_MAX_LENGTH } from '../validation/personalTask';
import {
  cleanComment,
  containsSin,
  FEEDBACK_COMMENT_MAX_LENGTH,
} from '../validation/taskFeedback';
import { reportProblemError } from '../validation/problemReport';
import { CONFLICT, NOT_FOUND, UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { latency } from './mockLatency';

/*
 * In-browser stand-in for the checklist endpoints (#17) until the backend has the task library
 * (#16) and student task states. It mirrors the contract in httpChecklistApi.js. Statuses and
 * personal tasks are kept per signed-in student in this browser; the real backend keeps them in
 * student_task_states.
 */

const CHECKLIST_KEY = 'hfx.mock.checklist';
const LATENCY_MS = latency();

// #21 story: personal tasks land in Do soon (like any task, they move up to Do now when due within
// 7 days). Wireframe p. 22 had Do soon only when dated within 30 days, else Later.
const PERSONAL_GROUP = 'do_soon';

let library = MOCK_TASK_LIBRARY;

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, CHECKLIST_KEY)) ?? {};
  } catch {
    return {};
  }
}

function loadState(email) {
  // documentTicks: { [taskId]: [document name] } (user_document_ticks in the ERD).
  return { statuses: {}, personal: [], nextPersonalId: 1, documentTicks: {}, ...readAll()[email] };
}

function saveState(email, state) {
  writeStorage(localStorage, CHECKLIST_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  return email;
}

/** The finished onboarding answers; 409 until onboarding is done (nothing to filter by yet). */
async function profileAnswers() {
  const onboarding = await getOnboarding();
  if (!onboarding.completed) throw new ApiError(CONFLICT, 'Finish onboarding first');
  return onboarding.answers;
}

// #19: only tasks for the student's school and international status.
function isVisible(task, answers) {
  if (task.is_international_only && !answers.is_international) return false;
  return task.school_ids.length === 0 || task.school_ids.includes(answers.school_id);
}

// #22: arrival date + the task's days, or a fixed date, or none.
function dueDate(task, answers) {
  if (task.deadline_type === 'arrival_relative') {
    return addDays(answers.arrival_date, task.deadline_days_offset);
  }
  if (task.deadline_type === 'fixed_date') return task.fixed_deadline_date;
  return null;
}

function visibleTasks(answers) {
  return library.filter((task) => isVisible(task, answers));
}

function statusOf(state, task) {
  return state.statuses[task.id] ?? 'not_started';
}

// #20: prerequisites the student can see that aren't Done or Applied yet.
function blockers(task, visible, state) {
  return visible
    .filter((other) => task.depends_on.includes(other.slug) && !isFinished(statusOf(state, other)))
    .map((other) => ({ id: other.id, title: other.title }));
}

function toLibraryItem(task, visible, state, answers) {
  const blockedBy = blockers(task, visible, state);
  return {
    id: task.id,
    title: task.title,
    short_description: task.short_description,
    category: task.category,
    priority_group: task.priority_group,
    estimated_time_minutes: task.estimated_time_minutes,
    is_personal: false,
    due_date: dueDate(task, answers),
    status: statusOf(state, task),
    locked: blockedBy.length > 0,
    blocked_by: blockedBy,
  };
}

function toPersonalItem(task) {
  return {
    id: task.id,
    title: task.title,
    short_description: '',
    category: 'personal',
    priority_group: PERSONAL_GROUP,
    estimated_time_minutes: null,
    is_personal: true,
    due_date: task.due_date,
    status: task.status,
    locked: false,
    blocked_by: [],
  };
}

/** `{ display_name, tasks }` for the signed-in student: library tasks first, then personal ones. */
export async function getChecklist() {
  await simulateLatency();
  const email = signedInEmail();
  const answers = await profileAnswers();
  const state = loadState(email);
  const visible = visibleTasks(answers);
  return {
    // #14: the display name is only set from Profile, which doesn't exist yet.
    display_name: null,
    tasks: [
      ...visible.map((task) => toLibraryItem(task, visible, state, answers)),
      ...state.personal.map(toPersonalItem),
    ],
  };
}

// A test library can carry its page content inline as `details`.
function taskDetails(task) {
  return { ...MOCK_TASK_DETAILS[task.slug], ...task.details };
}

// The ticked documents that are still on the task's list (an admin may have removed one since).
function tickedDocuments(state, task) {
  const documents = taskDetails(task).required_documents ?? [];
  const ticked = state.documentTicks[task.id] ?? [];
  return documents.filter((document) => ticked.includes(document));
}

/**
 * #18 Task page (wireframe p. 23): the checklist item plus full_description, required_documents,
 * ticked_documents (the ones this student has ticked), official_links [{label, url}], source_url,
 * last_verified_at, is_application, has_guide and place ({name, address, phone, operating_hours,
 * holiday_closures} or null). A task that doesn't exist or doesn't apply to the student is a 404,
 * like the status update (#19).
 */
// What a task without its own details shows. withDefaults applies them with ??, so null counts as missing.
const DETAIL_DEFAULTS = {
  required_documents: [],
  official_links: [],
  source_url: null,
  last_verified_at: null,
  is_application: false,
  has_guide: false,
};
const withDefaults = (values, defaults) =>
  Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, values[key] ?? fallback]));

export async function getTask(taskId) {
  await simulateLatency();
  const email = signedInEmail();
  const answers = await profileAnswers();
  const visible = visibleTasks(answers);
  const task = visible.find((item) => item.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');

  const details = taskDetails(task);
  const filled = withDefaults(details, DETAIL_DEFAULTS);
  const state = loadState(email);
  return {
    ...toLibraryItem(task, visible, state, answers),
    full_description: details.full_description ?? task.short_description,
    required_documents: filled.required_documents,
    ticked_documents: tickedDocuments(state, task),
    official_links: filled.official_links,
    source_url: filled.source_url,
    last_verified_at: filled.last_verified_at,
    is_application: filled.is_application,
    has_guide: filled.has_guide,
    place: MOCK_PLACES[details.place] ?? null,
  };
}

// The onboarding choice for a school we don't list: no campus to start directions from.
const NO_CAMPUS_SCHOOL = 'OTHER';

function campus(schoolId) {
  if (schoolId === NO_CAMPUS_SCHOOL) return null;
  const school = SEEDED_SCHOOLS.find((item) => item.id === schoolId);
  return school ? `${school.name}, Halifax` : null;
}

/**
 * #55 Prepare my visit: the task's office (GET /places/{id} shape), its documents with this
 * student's ticks (shared with the task page), today's and tomorrow's hours in Halifax time with
 * holidays applied, the official link and directions from the student's campus. 404 when the
 * task doesn't apply or has no office. `today` is only for tests.
 */
// The task's office as the visit pack shows it, or a 404 when the task has none.
function visitPlace(details) {
  const office = MOCK_PLACES[details.place];
  if (!office) throw new ApiError(NOT_FOUND, 'This task has no office to visit');
  return { id: details.place, website: null, typical_wait_minutes: null, ...office };
}

export async function getVisitPack(taskId, today = todayInHalifax()) {
  await simulateLatency();
  const email = signedInEmail();
  const answers = await profileAnswers();
  const task = visibleTasks(answers).find((item) => item.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  const details = taskDetails(task);
  const place = visitPlace(details);
  // #15: from the student's saved address, else their campus.
  const address = await getAddress();
  const origin = address ?? campus(answers.school_id);
  return {
    task_id: task.id,
    title: task.title,
    place,
    required_documents: withDefaults(details, DETAIL_DEFAULTS).required_documents,
    ticked_documents: tickedDocuments(loadState(email), task),
    today: dayHours(place, today),
    tomorrow: dayHours(place, addDays(today, 1)),
    official_url: details.source_url ?? place.website,
    directions: {
      origin,
      from_campus: address === null && origin !== null,
      destination: place.address,
    },
  };
}

function checkStatus(status) {
  if (!STATUSES.includes(status)) throw new ApiError(UNPROCESSABLE, 'Invalid status');
}

/**
 * Sets a library task's status. A locked task can still be changed (the page warns, #20).
 * Applied is only for tasks that are applications (422 otherwise, #21).
 * Returns `{ id, status, unlocked }`, where unlocked lists tasks this change just unlocked (#61).
 */
export async function updateTaskStatus(taskId, status) {
  await simulateLatency();
  const email = signedInEmail();
  checkStatus(status);
  const answers = await profileAnswers();
  const visible = visibleTasks(answers);
  // A task that doesn't apply to this student is a 404, same as one that doesn't exist.
  const task = visible.find((item) => item.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  if (status === 'applied' && !taskDetails(task).is_application) {
    throw new ApiError(UNPROCESSABLE, 'Applied is only for application tasks');
  }

  const state = loadState(email);
  const lockedBefore = new Set(
    visible.filter((item) => blockers(item, visible, state).length).map((item) => item.id),
  );
  const next = { ...state, statuses: { ...state.statuses, [taskId]: status } };
  saveState(email, next);

  const unlocked = visible
    .filter((item) => lockedBefore.has(item.id) && blockers(item, visible, next).length === 0)
    .map((item) => ({ id: item.id, title: item.title }));
  return { id: taskId, status, unlocked };
}

/**
 * #18 Ticks one of a library task's documents on or off for the signed-in student; the ticks are
 * saved for them (the visit pack, #55, will share them). Returns `{ id, ticked_documents }`.
 * 404 like the other task calls; 422 when the document isn't on the task's list or ticked isn't
 * true/false.
 */
// The state with one document ticked or unticked on a task.
function withTick(state, taskId, document, ticked) {
  const others = (state.documentTicks[taskId] ?? []).filter((name) => name !== document);
  return { ...state, documentTicks: { ...state.documentTicks, [taskId]: ticked ? [...others, document] : others } };
}

const isTaskDocument = (task, document) => (taskDetails(task).required_documents ?? []).includes(document);

export async function setDocumentTick(taskId, document, ticked) {
  await simulateLatency();
  const email = signedInEmail();
  if (typeof ticked !== 'boolean') throw new ApiError(UNPROCESSABLE, 'Invalid tick');
  const answers = await profileAnswers();
  const task = visibleTasks(answers).find((item) => item.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  if (!isTaskDocument(task, document)) throw new ApiError(UNPROCESSABLE, "Not one of this task's documents");

  const next = withTick(loadState(email), taskId, document, ticked);
  saveState(email, next);
  return { id: taskId, ticked_documents: tickedDocuments(next, task) };
}

/** Sets a personal task's status. Personal tasks are private to their owner (CLAUDE.md §8). */
export async function updatePersonalTaskStatus(personalTaskId, status) {
  await simulateLatency();
  const email = signedInEmail();
  checkStatus(status);
  // Personal tasks are never applications (wireframe p. 26: no Applied).
  if (status === 'applied') throw new ApiError(UNPROCESSABLE, 'Applied is only for application tasks');
  const state = loadState(email);
  if (!state.personal.some((task) => task.id === personalTaskId)) {
    throw new ApiError(NOT_FOUND, 'Task not found');
  }
  const personal = state.personal.map((task) =>
    task.id === personalTaskId ? { ...task, status } : task,
  );
  saveState(email, { ...state, personal });
  return { id: personalTaskId, status, unlocked: [] };
}

const isTitle = (title) => typeof title === 'string' && title.trim() !== '' && title.trim().length <= TITLE_MAX_LENGTH;
const isDueDate = (dueDate) => dueDate === null || /^\d{4}-\d{2}-\d{2}$/.test(dueDate);
const isNotes = (notes) => typeof notes === 'string' && notes.length <= NOTES_MAX_LENGTH;

function isValidPersonalTask({ title, due_date, notes }) {
  return isTitle(title) && isDueDate(due_date) && isNotes(notes);
}

/**
 * #21 Add a task: `{ title, due_date | null, notes }` → the new task as it appears on the
 * checklist (status Not started). Only the student who added it ever sees it.
 */
export async function addPersonalTask({ title, due_date = null, notes = '' }) {
  await simulateLatency();
  const email = signedInEmail();
  if (!isValidPersonalTask({ title, due_date, notes })) {
    throw new ApiError(UNPROCESSABLE, 'Invalid task');
  }
  const state = loadState(email);
  const task = {
    id: state.nextPersonalId,
    title: title.trim(),
    due_date,
    notes,
    status: 'not_started',
  };
  saveState(email, { ...state, personal: [...state.personal, task], nextPersonalId: task.id + 1 });
  return toPersonalItem(task);
}

/**
 * #21 Personal task page (wireframe p. 26): `{ id, title, due_date, notes, status }`. A task that
 * doesn't exist and someone else's task both give the same 404, so nobody learns the other exists.
 */
export async function getPersonalTask(personalTaskId) {
  await simulateLatency();
  const email = signedInEmail();
  const task = loadState(email).personal.find((item) => item.id === personalTaskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  return toPersonalPage(task);
}

function toPersonalPage(task) {
  return {
    id: task.id,
    title: task.title,
    due_date: task.due_date,
    notes: task.notes ?? '',
    status: task.status,
  };
}

/**
 * #21 Edit (wireframe p. 26): `{ title, due_date | null, notes }`, checked like Add a task (422).
 * The status stays as it was. Returns the task as getPersonalTask does; 404 like getPersonalTask.
 */
export async function updatePersonalTask(personalTaskId, { title, due_date = null, notes = '' }) {
  await simulateLatency();
  const email = signedInEmail();
  if (!isValidPersonalTask({ title, due_date, notes })) {
    throw new ApiError(UNPROCESSABLE, 'Invalid task');
  }
  const state = loadState(email);
  const task = state.personal.find((item) => item.id === personalTaskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  const updated = { ...task, title: title.trim(), due_date, notes };
  const personal = state.personal.map((item) => (item.id === personalTaskId ? updated : item));
  saveState(email, { ...state, personal });
  return toPersonalPage(updated);
}

/** #21 Delete (wireframe p. 26): removes the task for good. 404 like getPersonalTask. */
export async function deletePersonalTask(personalTaskId) {
  await simulateLatency();
  const email = signedInEmail();
  const state = loadState(email);
  if (!state.personal.some((task) => task.id === personalTaskId)) {
    throw new ApiError(NOT_FOUND, 'Task not found');
  }
  const personal = state.personal.filter((task) => task.id !== personalTaskId);
  saveState(email, { ...state, personal });
}

/** Test helper: the notes saved on one of `email`'s personal tasks (the list doesn't show them). */
export function mockPersonalTaskNotes(email, personalTaskId) {
  return loadState(email).personal.find((task) => task.id === personalTaskId)?.notes;
}

/** Test helper: adds a personal task for `email` without going through the page. */
export function addMockPersonalTask(
  email,
  { title, due_date = null, notes = '', status = 'not_started' },
) {
  const state = loadState(email);
  const task = { id: state.nextPersonalId, title, due_date, notes, status };
  saveState(email, { ...state, personal: [...state.personal, task], nextPersonalId: task.id + 1 });
  return task;
}

const NO_FEEDBACK = { is_helpful: null, comment: null };

/** #59: the library task this student can see, or 404 (personal tasks have no feedback). */
async function feedbackTask(taskId) {
  const answers = await profileAnswers();
  const task = visibleTasks(answers).find((item) => item.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  return task;
}

/**
 * #59 Was this helpful?: the student's answer on a library task, `{ is_helpful, comment }`, both
 * null before they have answered. 404 like the other task calls.
 */
export async function getTaskFeedback(taskId) {
  await simulateLatency();
  const email = signedInEmail();
  await feedbackTask(taskId);
  return loadState(email).feedback?.[taskId] ?? NO_FEEDBACK;
}

/**
 * #59: saves or replaces the answer (one per student per task), so send the comment again when
 * only the thumb changes. The comment is trimmed (blank = null). 422 for a thumb that isn't
 * true/false, a comment over 500 characters or one holding a SIN (never stored, CLAUDE.md §8).
 */
// A comment is optional; one is refused when too long, then when it holds a SIN.
function feedbackCommentProblem(cleaned) {
  if (!cleaned) return undefined;
  if (cleaned.length > FEEDBACK_COMMENT_MAX_LENGTH) return 'Comment is too long';
  return containsSin(cleaned) ? "Please don't include a Social Insurance Number" : undefined;
}

export async function saveTaskFeedback(taskId, { is_helpful, comment = null } = {}) {
  await simulateLatency();
  const email = signedInEmail();
  if (typeof is_helpful !== 'boolean') throw new ApiError(UNPROCESSABLE, 'Choose helpful or not helpful');
  const cleaned = cleanComment(comment);
  const problem = feedbackCommentProblem(cleaned);
  if (problem) throw new ApiError(UNPROCESSABLE, problem);
  await feedbackTask(taskId);

  const state = loadState(email);
  const answer = { is_helpful, comment: cleaned };
  saveState(email, { ...state, feedback: { ...state.feedback, [taskId]: answer } });
  return answer;
}

/**
 * #111 Report a problem on a library task: `{ id, reason, comment, status: 'open' }`. The student
 * has one open report per task, so reporting again updates it (same id). 422 for an unknown
 * reason, Other without a comment, a comment over 1000 characters or one holding a SIN.
 */
// A second report on a task keeps the first one's number; a new one takes the next.
function reportIdFor(state, taskId) {
  return state.reports?.[taskId]?.id ?? (state.nextReportId ?? 1);
}

function withReport(state, taskId, report) {
  const nextReportId = Math.max(state.nextReportId ?? 1, report.id + 1);
  return { ...state, reports: { ...(state.reports ?? {}), [taskId]: report }, nextReportId };
}

export async function reportProblem(taskId, { reason, comment = null } = {}) {
  await simulateLatency();
  const email = signedInEmail();
  const problem = reportProblemError({ reason, comment });
  if (problem) throw new ApiError(UNPROCESSABLE, problem);
  await feedbackTask(taskId);

  const state = loadState(email);
  const report = { id: reportIdFor(state, taskId), reason, comment: cleanComment(comment), status: 'open' };
  saveState(email, withReport(state, taskId, report));
  return report;
}

/** Test helper: use a different task library (call resetMockChecklist() afterwards). */
export function setMockTaskLibrary(tasks) {
  library = tasks;
}

/** Test helper: forget every student's checklist and restore the seeded library. */
export function resetMockChecklist() {
  library = MOCK_TASK_LIBRARY;
  removeStorage(localStorage, CHECKLIST_KEY);
}
