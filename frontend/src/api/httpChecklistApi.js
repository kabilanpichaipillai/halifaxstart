import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#17). All three need a signed-in student.
 *   GET /api/v1/checklist -> 200 {
 *     display_name: string | null,
 *     tasks: [{id, title, short_description, category, priority_group, estimated_time_minutes | null,
 *              is_personal, due_date: "YYYY-MM-DD" | null, status, locked,
 *              blocked_by: [{id, title}], effective_group, deadline_state}],
 *     progress: {done, total}
 *   }
 *   -> 409 when onboarding isn't finished (no school or arrival date to build the list from).
 *   Only tasks for the student's school and international status (#19). due_date is already
 *   worked out (arrival + offset, fixed date, or null; #22). priority_group is the task's usual
 *   group (do_now | do_soon | explore | later); the page moves unfinished tasks due within 7 days
 *   into Do now and puts personal tasks in do_soon (dated within 30 days) or later.
 *   status is not_started | in_progress | applied | done. locked = a prerequisite isn't Done or
 *   Applied (#20); blocked_by names them. effective_group is where the row shows today (unfinished
 *   and due within 7 days or overdue -> do_now) and deadline_state is none | ok | warning (due
 *   within 3 days) | overdue, both for today in Halifax (#168; same rules as checklist/rules.js).
 *   progress counts Done rows, personal ones included. The task page (#18) has both fields too.
 *
 *   PATCH /api/v1/checklist/tasks/{id}           {status} -> 200 {id, status, unlocked: [{id, title}]}
 *   PATCH /api/v1/checklist/personal-tasks/{id}  {status} -> 200 {id, status, unlocked: []}
 *   -> 404 for a task that doesn't exist or doesn't apply to the student, 422 for a bad status
 *      (including applied on a task that isn't an application; personal tasks never are).
 *   A locked task can still be changed. unlocked lists tasks the change just unlocked (#61).
 *
 *   #21 Add a task:
 *   POST /api/v1/checklist/personal-tasks  {title, due_date: "YYYY-MM-DD" | null, notes}
 *     -> 201 the new task, shaped like an item in `tasks` (is_personal: true, status not_started,
 *        priority_group do_soon, estimated_time_minutes null, locked false)
 *     -> 422 when title is empty or over 255 characters, due_date isn't a date, or notes are over
 *        1000 characters. Only its owner can ever see it (never admins, feedback or the assistant).
 *
 *   #18 Task page:
 *   GET /api/v1/checklist/tasks/{id}
 *     -> 200 the checklist item (fields above) plus {full_description,
 *        required_documents: [string], ticked_documents: [string] (the ones this student has
 *        ticked, only names still in required_documents), official_links: [{label, url}], source_url,
 *        last_verified_at: "YYYY-MM-DD" | null, is_application, has_guide,
 *        place: {name, address, phone, operating_hours: {mon..sun: [{opens, closes}]},
 *                holiday_closures: [{date, name}]} | null}
 *        Office details come from the Place linked to the task, not the task itself (Q10).
 *     -> 404 when the task doesn't exist or doesn't apply to the student (#19).
 *
 *   PATCH /api/v1/checklist/tasks/{id}/documents  {document: string, ticked: boolean}
 *     -> 200 {id, ticked_documents: [string]}. Saved per student (user_document_ticks); the
 *        visit pack (#55) shows the same ticks.
 *     -> 404 as above, 422 when document isn't in the task's required_documents.
 *
 *   #55 Visit pack ("Prepare my visit", shown when the task has a place):
 *   GET /api/v1/checklist/tasks/{id}/visit-pack
 *     -> 200 {task_id, title, place: (GET /places/{id} shape, httpPlacesApi.js),
 *             required_documents: [string], ticked_documents: [string] (same ticks as above),
 *             today: {date: "YYYY-MM-DD", periods: [{opens, closes}], holiday: string | null},
 *             tomorrow: (same shape), official_url: string | null,
 *             directions: {origin: string | null, from_campus: boolean, destination: string | null}}
 *        today/tomorrow are Halifax days; no periods = closed, and holiday names the closure.
 *        official_url is the task's source, else the office's website. directions.origin is the
 *        student's campus ("Saint Mary's University, Halifax") until #15 adds an address, or null
 *        (school Other), when the maps app starts from where the student is; the page builds the
 *        bus-directions link and says "from campus" when from_campus is true.
 *     -> 404 when the task doesn't apply to the student or has no (active) office; 409 before
 *        onboarding is finished.
 *
 *   #59 Was this helpful? (library tasks only; personal tasks have no such route):
 *   GET /api/v1/checklist/tasks/{id}/feedback  -> 200 {is_helpful: boolean | null, comment: string | null}
 *     (both null before the student has answered, so the page can show their earlier choice).
 *   PUT /api/v1/checklist/tasks/{id}/feedback  {is_helpful: boolean, comment?: string | null}
 *     -> 200 the saved answer. Replaces any earlier one, so send the comment again when only the
 *        thumb changes. The comment is trimmed (blank = null), at most 500 characters.
 *     -> 422 missing/non-boolean is_helpful, a longer comment, or one holding a SIN; 404 as above.
 *
 *   #48/#111 Report a problem (library tasks only):
 *   POST /api/v1/checklist/tasks/{id}/report
 *        {reason: wrong_information | scam | spam | harassment | other, comment?: string | null}
 *     -> 201 {id, reason, comment, status: "open"} for a new report, 200 with the same shape when
 *        it updates the student's open report on this task (reporting twice updates the first).
 *        After an admin handles it, reporting again starts a new report.
 *     -> 422 unknown reason, no comment for Other, comment over 1000 characters or holding a SIN;
 *        404 / 409 as above. The page then says "Thanks, we'll look into it."
 *
 *   #21 Personal task page:
 *   GET /api/v1/checklist/personal-tasks/{id}
 *     -> 200 {id, title, due_date: "YYYY-MM-DD" | null, notes, status}
 *     -> 404 when it doesn't exist or belongs to another student (same answer for both).
 *
 *   #21 Edit and Delete a personal task (same 404 rule):
 *   PUT    /api/v1/checklist/personal-tasks/{id}  {title, due_date: "YYYY-MM-DD" | null, notes}
 *     -> 200 {id, title, due_date, notes, status} (status unchanged); 422 as for POST.
 *   DELETE /api/v1/checklist/personal-tasks/{id}  -> 204, removed for good.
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

export function getTask(taskId) {
  return request(`/api/v1/checklist/tasks/${taskId}`, { method: 'GET' });
}

export function setDocumentTick(taskId, document, ticked) {
  return request(`/api/v1/checklist/tasks/${taskId}/documents`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document, ticked }),
  });
}

export function getPersonalTask(personalTaskId) {
  return request(`/api/v1/checklist/personal-tasks/${personalTaskId}`, { method: 'GET' });
}

export function updatePersonalTask(personalTaskId, { title, due_date = null, notes = '' }) {
  return request(`/api/v1/checklist/personal-tasks/${personalTaskId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, due_date, notes }),
  });
}

export async function deletePersonalTask(personalTaskId) {
  await request(`/api/v1/checklist/personal-tasks/${personalTaskId}`, { method: 'DELETE' });
}

export function addPersonalTask({ title, due_date = null, notes = '' }) {
  return request('/api/v1/checklist/personal-tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, due_date, notes }),
  });
}

// #55 Visit pack (contract above).
export function getVisitPack(taskId) {
  return request(`/api/v1/checklist/tasks/${taskId}/visit-pack`, { method: 'GET' });
}

// #59 Was this helpful? (contract above).
export function getTaskFeedback(taskId) {
  return request(`/api/v1/checklist/tasks/${taskId}/feedback`, { method: 'GET' });
}

export function saveTaskFeedback(taskId, { is_helpful, comment = null }) {
  return request(`/api/v1/checklist/tasks/${taskId}/feedback`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_helpful, comment }),
  });
}

// #111 Report a problem (contract above).
export function reportProblem(taskId, { reason, comment = null }) {
  return request(`/api/v1/checklist/tasks/${taskId}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason, comment }),
  });
}
