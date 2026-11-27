import { containsSin } from './askQuestion';

// #59: the comment box's limit. Same as the backend (app/models/task_feedback.py).
export const FEEDBACK_COMMENT_MAX_LENGTH = 500;

// CLAUDE.md §8: a SIN is never sent or stored, so the page checks before saving (the backend
// refuses one too). Same nine-digit rule as the Ask box.
export const FEEDBACK_SIN_REFUSAL = "Please don't include your SIN (Social Insurance Number).";

export { containsSin };

/** The comment as the backend stores it: trimmed, and a blank one is no comment. */
export function cleanComment(comment) {
  if (typeof comment !== 'string') return null;
  return comment.trim() || null;
}
