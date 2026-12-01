import { REPORT_REASONS } from '../validation/problemReport';
import { DAY_MS } from '../utils/time';

// #112 (A5): helpers for the admin report queue.

// The backend sends UTC times without a zone (MariaDB DATETIME, CLAUDE.md §9).
function utc(value) {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
}

/** How long ago a report was made, in whole days: "Today", "1 day ago", "7 days ago". */
export function reportAge(createdAt, now = new Date()) {
  const days = Math.floor((now - utc(createdAt)) / DAY_MS);
  if (days < 1) return 'Today';
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export function reasonLabel(value) {
  return REPORT_REASONS.find((reason) => reason.value === value)?.label ?? value;
}

// What the Resolved and Dismissed tabs show for action_taken.
const OUTCOME_LABELS = { resolved: 'Resolved', dismissed: 'Dismissed', hidden: 'Hidden' };

export function outcomeLabel(actionTaken) {
  return OUTCOME_LABELS[actionTaken] ?? actionTaken;
}

export function handledOn(value) {
  const options = { year: 'numeric', month: 'short', day: 'numeric' };
  return utc(value).toLocaleDateString(undefined, options);
}
