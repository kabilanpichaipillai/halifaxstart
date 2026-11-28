import { ApiError } from './ApiError';

/*
 * #23 guide endpoints on the FastAPI backend. The guide has no in-browser mock: it always uses these
 * (tests answer them with src/test/fakeGuideBackend.js).
 * All need a signed-in, verified student; 404 when the task has no guide or isn't on their
 * checklist, 409 before onboarding is finished.
 *
 *   GET  /api/v1/checklist/tasks/{id}/guide
 *     -> 200 {task_id, title, back_label, finished_message, finished_title, finished_body,
 *             steps: [{id, type, title, body, source: {label, url, last_verified_at},
 *                      options?, items?, requireAll, link?, showsPlace, variesBy?, variants?,
 *                      finish}],
 *             progress: {step, answers, status: not_started | in_progress | paused | completed}}
 *        An option is {value, label, pause?, goTo?, finish}; pause.task is {id, title} or null.
 *        items is "task_documents" (the task's own documents and ticks); requireAll (checklist,
 *        default false) keeps Next off until every one is ticked (#23). variants maps each
 *        answer to the question named by variesBy to {title, body, link, showsPlace}, null where
 *        the step's own value stays (#24 online / in person; see stepFor in guides/flow.js).
 *   PUT  /api/v1/checklist/tasks/{id}/guide  {step, answers}
 *     -> 200 progress; 422 for an answer the guide doesn't offer (so a SIN can never be saved),
 *        409 for a step the answers don't reach (no study permit never reaches step 5, #24).
 *   POST /api/v1/checklist/tasks/{id}/guide/finish
 *     -> 200 {id, status, unlocked: [{id, title}]}; status is "applied" for an application task
 *        (SIN), else "done" (#23). 409 unless the saved step is the last one (the `finish`
 *        screen) and the answers finish the guide.
 */
async function request(path, options) {
  const response = await fetch(path, { credentials: 'include', ...options });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

const guidePath = (taskId) => `/api/v1/checklist/tasks/${taskId}/guide`;

export function getGuide(taskId) {
  return request(guidePath(taskId), { method: 'GET' });
}

export function saveProgress(taskId, { step, answers }) {
  return request(guidePath(taskId), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step, answers }),
  });
}

export function finishGuide(taskId) {
  return request(`${guidePath(taskId)}/finish`, { method: 'POST' });
}
