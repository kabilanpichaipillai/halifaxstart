import { percentHelpful, rankFeedback } from '../admin/feedback';
import { ApiError } from './ApiError';
import { getCurrentUser } from './mockAuthApi';
import { listTasks } from './mockTasksAdminApi';
import { FORBIDDEN, NOT_FOUND } from './statusCodes';

/*
 * #49 (A6): in-browser stand-in for the feedback ranking (contract in httpFeedbackAdminApi.js).
 * The student mock and the admin Tasks mock number their tasks differently, so these are sample
 * answers on the admin mock's tasks: that keeps "Open in editor" on the right task. The real
 * backend ranks what students actually answered.
 */

// [task id, is_helpful, comment, updated_at]: one row per (made-up) student.
const SAMPLE_ANSWERS = [
  [1, false, 'The office moved to Barrington Street.', '2026-11-20T14:05:00'],
  [1, true, 'Hours were right, thanks.', '2026-11-18T10:30:00'],
  [1, false, 'Took me three visits, the list of documents is incomplete.', '2026-11-10T16:45:00'],
  [1, false, null, '2026-11-05T09:00:00'],
  [2, true, null, '2026-11-19T11:00:00'],
  [2, true, 'Clear steps.', '2026-11-12T13:20:00'],
  [2, false, null, '2026-11-08T15:10:00'],
  [3, true, null, '2026-11-21T08:40:00'],
  [3, true, null, '2026-11-16T12:00:00'],
  [3, true, null, '2026-11-14T17:30:00'],
  [3, true, null, '2026-11-02T10:15:00'],
  [4, false, null, '2026-11-22T09:50:00'],
];

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user.is_admin) throw new ApiError(FORBIDDEN, 'Not allowed');
}

function answersFor(taskId) {
  return SAMPLE_ANSWERS.filter(([id]) => id === taskId);
}

function row(task) {
  const answers = answersFor(task.id);
  const helpful = answers.filter(([, isHelpful]) => isHelpful).length;
  return {
    task: { id: task.id, title: task.title },
    is_active: task.is_active,
    helpful,
    not_helpful: answers.length - helpful,
    responses: answers.length,
    percent_helpful: percentHelpful(helpful, answers.length),
    comment_count: answers.filter(([, , comment]) => comment).length,
  };
}

/** Every active task, plus turned-off ones that still have feedback, ranked worst first. */
export async function getFeedbackRanking() {
  await requireAdmin();
  const tasks = await listTasks();
  return rankFeedback(tasks.filter((t) => t.is_active || answersFor(t.id).length).map(row));
}

/** One task's totals and its comments, newest first, with nothing about who wrote them. */
export async function getTaskFeedbackDetail(taskId) {
  await requireAdmin();
  const task = (await listTasks()).find((t) => t.id === taskId);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  const comments = answersFor(taskId)
    .filter(([, , comment]) => comment)
    .map(([, is_helpful, comment, updated_at]) => ({ is_helpful, comment, updated_at }))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return { ...row(task), comments };
}
