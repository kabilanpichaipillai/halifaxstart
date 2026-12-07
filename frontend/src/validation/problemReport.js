import { REPORT_REASONS } from '../utils/choices';
import { cleanComment, containsSin, FEEDBACK_SIN_REFUSAL } from './taskFeedback';

// #181: the list lives in src/utils/choices.js; the forms still get it from here.
export { REPORT_REASONS };

// Same limit as the backend (app/models/problem_report.py REPORT_COMMENT_MAX_LENGTH).
export const REPORT_COMMENT_MAX_LENGTH = 1000;

export const REASON_REQUIRED = 'Choose a reason.';
export const OTHER_NEEDS_COMMENT = "Tell us what's wrong when the reason is Other.";
export const COMMENT_TOO_LONG = `Keep the comment to ${REPORT_COMMENT_MAX_LENGTH} characters.`;
export { cleanComment, FEEDBACK_SIN_REFUSAL as REPORT_SIN_REFUSAL };

const REASON_VALUES = new Set(REPORT_REASONS.map((reason) => reason.value));

/**
 * Why the report can't be sent as it is, or null when it can. The backend applies the same
 * rules (a SIN is never sent or stored, CLAUDE.md §8), so the mock uses this too.
 */
// An optional comment is refused when too long, then when it holds a SIN.
function commentProblem(cleaned) {
  if (!cleaned) return null;
  if (cleaned.length > REPORT_COMMENT_MAX_LENGTH) return COMMENT_TOO_LONG;
  return containsSin(cleaned) ? FEEDBACK_SIN_REFUSAL : null;
}

export function reportProblemError({ reason, comment }) {
  if (!REASON_VALUES.has(reason)) return REASON_REQUIRED;
  const cleaned = cleanComment(comment);
  if (reason === 'other' && !cleaned) return OTHER_NEEDS_COMMENT;
  return commentProblem(cleaned);
}
