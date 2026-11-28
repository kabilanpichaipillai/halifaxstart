import { ApiError } from './ApiError';

/*
 * #49 (A6) contract served by the FastAPI backend. Admins only: 401 signed out, 403 for a student.
 *   GET /api/v1/admin/feedback
 *     -> 200 {min_responses: 3, ranked: [row], not_enough_data: [row]}
 *        ranked is worst first (lowest percent_helpful, then most not_helpful, then title);
 *        not_enough_data holds tasks with fewer than min_responses, most responses first. Every
 *        active task is listed, plus turned-off tasks that still have feedback.
 *   GET /api/v1/admin/feedback/tasks/{task_id}
 *     -> 200 row plus comments: [{is_helpful, comment, updated_at}], newest first; 404 unknown task
 *   row = {task: {id, title}, is_active, helpful, not_helpful, responses,
 *          percent_helpful: integer (rounded half up) | null with no responses, comment_count}
 *   Comments are anonymous: nothing says who wrote them. Personal tasks never appear.
 */

async function request(path) {
  const response = await fetch(`/api/v1/admin/feedback${path}`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : undefined);
}

export function getFeedbackRanking() {
  return request('');
}

export function getTaskFeedbackDetail(taskId) {
  return request(`/tasks/${taskId}`);
}
