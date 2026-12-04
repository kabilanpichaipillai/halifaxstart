import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { STATUSES } from '../utils/taskStatus';
import { UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { latency } from './mockLatency';

/*
 * #179: each signed-in student's checklist state in this browser (statuses, personal tasks,
 * document ticks, feedback, reports), shared by mockChecklistApi.js and mockPersonalTasksApi.js.
 * The real backend keeps it in student_task_states and the tables around it.
 */

const CHECKLIST_KEY = 'hfx.mock.checklist';
const LATENCY_MS = latency();

export async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, CHECKLIST_KEY)) ?? {};
  } catch {
    return {};
  }
}

export function loadState(email) {
  // documentTicks: { [taskId]: [document name] } (user_document_ticks in the ERD).
  return { statuses: {}, personal: [], nextPersonalId: 1, documentTicks: {}, ...readAll()[email] };
}

export function saveState(email, state) {
  writeStorage(localStorage, CHECKLIST_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

/** Test helper: forget every student's checklist. */
export function clearChecklistState() {
  removeStorage(localStorage, CHECKLIST_KEY);
}

export function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  return email;
}

export function checkStatus(status) {
  if (!STATUSES.includes(status)) throw new ApiError(UNPROCESSABLE, 'Invalid status');
}
