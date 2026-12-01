import { Link } from 'react-router-dom';
import {
  deadlineState,
  formatDue,
  formatMinutes,
  isFinished,
  STATUS_LABELS,
} from '../checklist/rules';

// Shape plus words, never colour alone (#22).
export const STATUS_ICONS = { not_started: '○', in_progress: '◐', applied: '◉', done: '✓' };

export function taskPath(task) {
  return task.is_personal ? `/tasks/personal/${task.id}` : `/tasks/${task.id}`;
}

function LockIcon() {
  return (
    <svg className="task-row__lock" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** #20: a locked task the student hasn't finished asks first before it opens (wireframe p. 24). */
export function asksBeforeOpening(task) {
  return task.locked && !isFinished(task.status);
}

/**
 * #17 row (wireframe p. 21): tick box to mark it done, then a link to the task page showing the
 * title, due date (or "No deadline"), status, a lock when blocked, and roughly how long it takes.
 * Opening a locked task calls `onOpenLocked(task, link)` instead, so the page can ask first.
 */
// Ctrl/Cmd/Shift-click opens a new tab or window: let the browser do that.
const isPlainClick = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;

// The title line: a lock when blocked, Personal for the student's own tasks, Overdue when late.
function TaskRowHeading({ task, state }) {
  return (
    <span className="task-row__heading">
      {task.locked && <LockIcon />}
      <span className="task-row__title">{task.title}</span>
      {task.locked && <span className="visually-hidden">(locked)</span>}
      {task.is_personal && <span className="tag">Personal</span>}
      {state === 'overdue' && <span className="chip chip--overdue">Overdue</span>}
    </span>
  );
}

export default function TaskRow({ task, today, onToggleDone, onOpenLocked }) {
  const done = task.status === 'done';
  const state = deadlineState(task, today);
  const time = formatMinutes(task.estimated_time_minutes);
  const blockers = task.blocked_by.map((blocker) => blocker.title).join(', ');

  function openTask(event) {
    if (!asksBeforeOpening(task) || !onOpenLocked) return;
    if (!isPlainClick(event)) return;
    event.preventDefault();
    onOpenLocked(task, event.currentTarget);
  }

  return (
    <li className={done ? 'task-row task-row--done' : 'task-row'}>
      <input
        type="checkbox"
        className="checkbox__input task-row__check"
        checked={done}
        onChange={() => onToggleDone(task)}
        aria-label={`Mark ${task.title} as done`}
      />
      <Link className="task-row__link" to={taskPath(task)} onClick={openTask}>
        <TaskRowHeading task={task} state={state} />
        {task.locked && <span className="task-row__blocked">Finish {blockers} first</span>}
        <span className="task-row__meta">
          <span className={`task-row__due task-row__due--${state}`}>{formatDue(task, today)}</span>
          <span className={`task-row__status task-row__status--${task.status}`}>
            <span aria-hidden="true">{STATUS_ICONS[task.status]}</span> {STATUS_LABELS[task.status]}
          </span>
          {time && <span className="task-row__time">{time}</span>}
        </span>
      </Link>
    </li>
  );
}
