import { ApiError } from './ApiError';

/*
 * Contract expected from the FastAPI backend (#57 Ask screen; answers come from F5.2/F5.3).
 * All need a signed-in, verified student.
 *
 *   Message = {id, role: 'student' | 'assistant', text, created_at,
 *              sources: [{type: 'task' | 'place', id, label}]}
 *   sources name the tasks and places an answer was based on (never outside URLs); the client
 *   links them to /tasks/{id} and /places/{id}. Student messages always have sources: [].
 *
 *   #170: the backend keeps conversations in the database (conversations, messages).
 *
 *   GET  /api/v1/assistant/conversation
 *     -> 200 {id, messages: [Message]}  the student's current (newest) conversation, oldest
 *        message first; {id: null, messages: []} when they have never asked anything.
 *   POST /api/v1/assistant/conversation/messages  {question}
 *     -> 201 {question: Message, answer: Message}, both saved to the current conversation
 *        (started on the first question). Surrounding spaces are trimmed.
 *     -> 422 when the question is empty, longer than MAX_QUESTION_LENGTH, or holds a SIN
 *        (validation/askQuestion.js); detail says why, and nothing is saved.
 *     -> 429 + Retry-After (seconds to midnight Halifax time) once the daily limit is reached (#52).
 *   POST /api/v1/assistant/conversations
 *     -> 201 {id, messages: []}  starts a new current conversation; the old one is kept.
 */
async function request(path, options) {
  const response = await fetch(path, { credentials: 'include', ...options });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  const message = typeof data?.detail === 'string' ? data.detail : undefined;
  throw new ApiError(response.status, message, Number(response.headers.get('Retry-After')) || 0);
}

export function getConversation() {
  return request('/api/v1/assistant/conversation', { method: 'GET' });
}

export function askQuestion(question) {
  return request('/api/v1/assistant/conversation/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
}

export function startNewConversation() {
  return request('/api/v1/assistant/conversations', { method: 'POST' });
}
