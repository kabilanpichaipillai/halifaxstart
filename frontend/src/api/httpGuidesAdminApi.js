import { ApiError } from './ApiError';

/*
 * #110/#23b (A9) admin guide step editor, served by the FastAPI backend
 * (backend/app/api/v1/admin_guides.py). Every route needs an admin session cookie: 401 signed out,
 * 403 for a student.
 *   GET  /api/v1/admin/guides       -> 200 [row], by title, turned-off guides included
 *   GET  /api/v1/admin/guides/{id}  -> 200 guide; 404 "Guide not found"
 *   POST /api/v1/admin/guides       {task_id, ...body} -> 201 guide, slug = the task's slug;
 *                                    404 unknown task, 409 the task already has a guide, 422
 *   PUT  /api/v1/admin/guides/{id}  body -> 200 guide, version + 1; 404; 422
 *   row   = {id, slug, task: {id, title}, title, step_count, is_active, version, updated_at}
 *   guide = row + {back_label, finished_message, finished_title, finished_body, steps}
 *   body  = {title, back_label, finished_message, finished_title, finished_body: [string], steps}
 *   steps (1 to 30, in order) have the guides.json shape the student guide player reads:
 *   {id, type: info | question | checklist | link_out, title, body: [string],
 *    source: {label, url, last_verified_at}}, plus options [{value, label, pause?, goTo?}] (2 to 6)
 *   for a question, items: "task_documents" and requireAll? for a checklist, link for a link-out,
 *   finish on the last step, and variesBy/variants/showsPlace, which the editor keeps as they are.
 *   A 422 names the step and the rule, e.g. "guide sin step method goes to unknown step x".
 */

// A schema 422's location, e.g. ["body", "steps", 3, "link", "url"], as "Step 4 › link › url".
function where(loc) {
  const parts = loc.filter((part) => part !== 'body');
  const named = parts.flatMap((part, i) => {
    if (part === 'steps' && Number.isInteger(parts[i + 1])) return [];
    if (Number.isInteger(part) && parts[i - 1] === 'steps') return [`Step ${part + 1}`];
    return [String(part)];
  });
  const text = named.join(' › ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The API's message: its own text, or each schema problem as "where: why". */
function errorMessage(detail) {
  if (typeof detail === 'string') return detail;
  if (!Array.isArray(detail) || detail.length === 0) return undefined;
  return detail.map((problem) => `${where(problem.loc ?? [])}: ${problem.msg}.`).join(' ');
}

async function request(method, path, body) {
  const response = await fetch(`/api/v1/admin/guides${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  throw new ApiError(response.status, errorMessage(data?.detail));
}

export function listGuides() {
  return request('GET', '');
}

export function getGuide(id) {
  return request('GET', `/${id}`);
}

export function createGuide(data) {
  return request('POST', '', data);
}

export function updateGuide(id, data) {
  return request('PUT', `/${id}`, data);
}
