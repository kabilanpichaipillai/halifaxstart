import { parseIsoDate, toIsoDate } from '../utils/dates';
import { DAY_MS, MINUTES_PER_HOUR } from '../utils/time';

/*
 * #17 checklist rules (wireframe p. 21). Pure functions so the page can regroup and recount the
 * moment a task is ticked, without waiting for the server. Dates are Halifax calendar dates
 * ("2026-09-05"); pass today's with todayInHalifax().
 */

// #17: in this order, each with a friendly line for when it is empty.
export const GROUPS = [
  { key: 'do_now', label: 'Do now', empty: "Nothing urgent right now. You're on top of things." },
  { key: 'do_soon', label: 'Do soon', empty: 'Nothing coming up soon.' },
  { key: 'explore', label: 'Explore', empty: 'Nothing to explore right now.' },
  { key: 'later', label: 'Later', empty: 'Nothing saved for later.' },
];

// #17: a task due within 7 days, or overdue, moves up into Do now whatever its usual group.
export const DO_NOW_WITHIN_DAYS = 7;

// #22: due within 3 days is shown in orange ("Due in 2 days"); past due in red with "Overdue".
export const WARNING_WITHIN_DAYS = 3;

export const STATUSES = ['not_started', 'in_progress', 'applied', 'done'];

export const STATUS_LABELS = {
  not_started: 'Not started',
  in_progress: 'In progress',
  applied: 'Applied',
  done: 'Done',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toUtc(iso) {
  const { year, month, day } = parseIsoDate(iso);
  return Date.UTC(year, month - 1, day);
}

/** "2026-08-24" + 7 → "2026-08-31" */
export function addDays(iso, days) {
  const date = new Date(toUtc(iso) + days * DAY_MS);
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Whole days from `fromIso` to `toIso`: negative when `toIso` is earlier. */
export function daysBetween(fromIso, toIso) {
  return Math.round((toUtc(toIso) - toUtc(fromIso)) / DAY_MS);
}

/** #20: Done and Applied both count as finished, so they unlock the tasks that depend on them. */
export function isFinished(status) {
  return status === 'done' || status === 'applied';
}

/** 'none' (no due date) | 'ok' | 'warning' (≤ 3 days) | 'overdue'. Finished tasks are never late. */
export function deadlineState(task, today) {
  if (!task.due_date) return 'none';
  if (isFinished(task.status)) return 'ok';
  const days = daysBetween(today, task.due_date);
  if (days < 0) return 'overdue';
  if (days <= WARNING_WITHIN_DAYS) return 'warning';
  return 'ok';
}

/** The group a task shows in: its usual one, unless it is unfinished and due within 7 days. */
export function effectiveGroup(task, today) {
  const urgent =
    task.due_date &&
    !isFinished(task.status) &&
    daysBetween(today, task.due_date) <= DO_NOW_WITHIN_DAYS;
  return urgent ? 'do_now' : task.priority_group;
}

/** "5 Sep", with the year added when it isn't this year ("30 Apr 2027"). */
export function formatShortDate(iso, today) {
  const { year, month, day } = parseIsoDate(iso);
  const short = `${day} ${MONTHS[month - 1]}`;
  return year === parseIsoDate(today).year ? short : `${short} ${year}`;
}

/** The due-date text on a row, e.g. "Was due 31 Aug", "Due in 2 days · 5 Sep", "No deadline". */
export function formatDue(task, today) {
  if (!task.due_date) return 'No deadline';
  const date = formatShortDate(task.due_date, today);
  const state = deadlineState(task, today);
  if (state === 'overdue') return `Was due ${date}`;
  if (state === 'warning') {
    const days = daysBetween(today, task.due_date);
    if (days === 0) return `Due today · ${date}`;
    if (days === 1) return `Due tomorrow · ${date}`;
    return `Due in ${days} days · ${date}`;
  }
  return `Due ${date}`;
}

/** 30 → "30 min", 60 → "1 h", 90 → "1 h 30 min"; '' when there is no estimate. */
export function formatMinutes(minutes) {
  if (!minutes) return '';
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** Earliest due date first, undated after; Done tasks drop to the bottom. Otherwise keeps order. */
// Done tasks after the rest.
function byDoneLast(a, b) {
  const doneA = a.status === 'done';
  const doneB = b.status === 'done';
  if (doneA === doneB) return 0;
  return doneA ? 1 : -1;
}

// Earliest due date first; undated tasks after every dated one.
function byDueDate(a, b) {
  const dueA = a.due_date ?? '9999-12-31';
  const dueB = b.due_date ?? '9999-12-31';
  if (dueA === dueB) return 0;
  return dueA < dueB ? -1 : 1;
}

export function sortTasks(tasks) {
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => byDoneLast(a.task, b.task) || byDueDate(a.task, b.task) || a.index - b.index)
    .map(({ task }) => task);
}

/**
 * The four groups in order with their sorted tasks. With `hideCompleted`, Done tasks are left out
 * and `hiddenCount` says how many, so an all-done group can say so instead of looking empty.
 */
export function groupTasks(tasks, today, { hideCompleted = false } = {}) {
  return GROUPS.map((group) => {
    const inGroup = sortTasks(tasks.filter((task) => effectiveGroup(task, today) === group.key));
    const shown = hideCompleted ? inGroup.filter((task) => task.status !== 'done') : inGroup;
    return { ...group, tasks: shown, hiddenCount: inGroup.length - shown.length };
  });
}

/** "X of Y done": every task on the list counts, personal ones included (#21). */
export function progress(tasks) {
  return { done: tasks.filter((task) => task.status === 'done').length, total: tasks.length };
}
