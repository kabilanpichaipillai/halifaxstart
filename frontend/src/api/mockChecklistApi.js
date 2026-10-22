import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { getOnboarding } from './mockOnboardingApi';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { addDays, daysBetween, isFinished, STATUSES } from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

/*
 * In-browser stand-in for the checklist endpoints (#17) until the backend has the task library
 * (#16) and student task states. It mirrors the contract in httpChecklistApi.js. Statuses and
 * personal tasks are kept per signed-in student in this browser; the real backend keeps them in
 * student_task_states.
 */

const CHECKLIST_KEY = 'hfx.mock.checklist';
const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : 300;

// #21 (wireframe p. 22): a personal task dated within 30 days goes in Do soon, otherwise Later.
const PERSONAL_DO_SOON_DAYS = 30;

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
  return { statuses: {}, personal: [], nextPersonalId: 1, ...readAll()[email] };
}

function saveState(email, state) {
  writeStorage(localStorage, CHECKLIST_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(401, 'Not signed in');
  return email;
}

/** The finished onboarding answers; 409 until onboarding is done (nothing to filter by yet). */
async function profileAnswers() {
  const onboarding = await getOnboarding();
  if (!onboarding.completed) throw new ApiError(409, 'Finish onboarding first');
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

function toPersonalItem(task, today) {
  const soon = task.due_date && daysBetween(today, task.due_date) <= PERSONAL_DO_SOON_DAYS;
  return {
    id: task.id,
    title: task.title,
    short_description: '',
    category: 'personal',
    priority_group: soon ? 'do_soon' : 'later',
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
  const today = todayInHalifax();
  return {
    // #14: the display name is only set from Profile, which doesn't exist yet.
    display_name: null,
    tasks: [
      ...visible.map((task) => toLibraryItem(task, visible, state, answers)),
      ...state.personal.map((task) => toPersonalItem(task, today)),
    ],
  };
}

function checkStatus(status) {
  if (!STATUSES.includes(status)) throw new ApiError(422, 'Invalid status');
}

/**
 * Sets a library task's status. A locked task can still be changed (the page warns, #20).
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
  if (!task) throw new ApiError(404, 'Task not found');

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

/** Sets a personal task's status. Personal tasks are private to their owner (CLAUDE.md §8). */
export async function updatePersonalTaskStatus(personalTaskId, status) {
  await simulateLatency();
  const email = signedInEmail();
  checkStatus(status);
  const state = loadState(email);
  if (!state.personal.some((task) => task.id === personalTaskId)) {
    throw new ApiError(404, 'Task not found');
  }
  const personal = state.personal.map((task) =>
    task.id === personalTaskId ? { ...task, status } : task,
  );
  saveState(email, { ...state, personal });
  return { id: personalTaskId, status, unlocked: [] };
}

/** Test helper: adds a personal task for `email` (adding them from the page is #21). */
export function addMockPersonalTask(email, { title, due_date = null, status = 'not_started' }) {
  const state = loadState(email);
  const task = { id: state.nextPersonalId, title, due_date, status };
  saveState(email, { ...state, personal: [...state.personal, task], nextPersonalId: task.id + 1 });
  return task;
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
