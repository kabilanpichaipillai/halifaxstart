import { PERCENT } from '../utils/numbers';
/*
 * #49 (A6) feedback ranking rules. The backend applies the same ones
 * (backend/app/services/admin_feedback.py); the mock uses these so both rank alike.
 */

// The client: tasks with fewer responses go in a separate "Not enough data yet" list.
export const MIN_RESPONSES = 3;

/** Whole percent, rounded half up (1 of 8 is 13); null with no responses. */
export function percentHelpful(helpful, responses) {
  if (responses === 0) return null;
  return Math.floor((2 * PERCENT * helpful + responses) / (2 * responses));
}

export function formatPercent(percent) {
  return percent === null ? '—' : `${percent}%`;
}

function byWorst(a, b) {
  return (
    a.percent_helpful - b.percent_helpful ||
    b.not_helpful - a.not_helpful ||
    a.task.title.localeCompare(b.task.title)
  );
}

function byMostResponses(a, b) {
  return b.responses - a.responses || a.task.title.localeCompare(b.task.title);
}

/** Worst first (lowest % helpful, then most thumbs down, then title); short of data apart. */
export function rankFeedback(rows) {
  return {
    min_responses: MIN_RESPONSES,
    ranked: rows.filter((r) => r.responses >= MIN_RESPONSES).sort(byWorst),
    not_enough_data: rows.filter((r) => r.responses < MIN_RESPONSES).sort(byMostResponses),
  };
}

/** e.g. "20 Nov 2026" for a comment's date. */
export function formatCommentDate(value) {
  return new Date(value).toLocaleDateString('en-CA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Halifax',
  });
}
