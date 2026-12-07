import { ApiError } from './ApiError';
import { NOTES_MAX_LENGTH, TITLE_MAX_LENGTH } from '../validation/personalTask';
import { NOT_FOUND, UNPROCESSABLE } from './statusCodes';
import { checkStatus, loadState, saveState, signedInEmail, simulateLatency } from './mockChecklistState';

/*
 * #21 personal tasks in the mock checklist API, split out of mockChecklistApi.js (#179), which
 * re-exports them so checklistApi still has every call. Personal tasks are private to their owner
 * (CLAUDE.md §8).
 */

// #21 story: personal tasks land in Do soon (like any task, they move up to Do now when due within
// 7 days). Wireframe p. 22 had Do soon only when dated within 30 days, else Later.
const PERSONAL_GROUP = 'do_soon';

/** A personal task as a checklist row. */
export function toPersonalItem(task) {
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

/** Sets a personal task's status. */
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
