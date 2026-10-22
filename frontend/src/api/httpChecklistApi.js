import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#17). All three need a signed-in student.
 *   GET /api/v1/checklist -> 200 {
 *     display_name: string | null,
 *     tasks: [{id, title, short_description, category, priority_group, estimated_time_minutes | null,
 *              is_personal, due_date: "YYYY-MM-DD" | null, status, locked,
 *              blocked_by: [{id, title}]}]
 *   }
 *   -> 409 when onboarding isn't finished (no school or arrival date to build the list from).
 *   Only tasks for the student's school and international status (#19). due_date is already
 *   worked out (arrival + offset, fixed date, or null; #22). priority_group is the task's usual
 *   group (do_now | do_soon | explore | later); the page moves unfinished tasks due within 7 days
 *   into Do now and puts personal tasks in do_soon (dated within 30 days) or later.
 *   status is not_started | in_progress | applied | done. locked = a prerequisite isn't Done or
 *   Applied (#20); blocked_by names them.
 *
 *   PATCH /api/v1/checklist/tasks/{id}           {status} -> 200 {id, status, unlocked: [{id, title}]}
 *   PATCH /api/v1/checklist/personal-tasks/{id}  {status} -> 200 {id, status, unlocked: []}
 *   -> 404 for a task that doesn't exist or doesn't apply to the student, 422 for a bad status.
 *   A locked task can still be changed. unlocked lists tasks the change just unlocked (#61).
 */
async function request(path, options) {
  const response = await fetch(path, { credentials: 'include', ...options });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

function patchStatus(path, status) {
  return request(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
}

export function getChecklist() {
  return request('/api/v1/checklist', { method: 'GET' });
}

export function updateTaskStatus(taskId, status) {
  return patchStatus(`/api/v1/checklist/tasks/${taskId}`, status);
}

export function updatePersonalTaskStatus(personalTaskId, status) {
  return patchStatus(`/api/v1/checklist/personal-tasks/${personalTaskId}`, status);
}
