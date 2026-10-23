import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { STATUS_ICONS } from '../components/TaskRow';
import { usePersonalTask } from '../hooks/usePersonalTask';
import { deadlineState, formatDue, STATUS_LABELS } from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

function BackLink() {
  return (
    <Link className="back-link task-page__back" to="/checklist">
      <span aria-hidden="true">‹ </span>Back to checklist
    </Link>
  );
}

/**
 * #21 Personal task (wireframe p. 26): a simpler page than a library task. Title, due date, notes
 * and status; no Applied, office or source. Shows the details only for now: the status selector,
 * Edit and Delete come later.
 */
export default function PersonalTaskPage() {
  const { taskId } = useParams();
  const { status, task, retry } = usePersonalTask(taskId);
  const [today] = useState(todayInHalifax);

  if (status === 'loading') {
    return (
      <div className="task-page">
        <BackLink />
        <p className="screen__text screen__text--muted" role="status">
          Loading your task…
        </p>
      </div>
    );
  }

  if (status === 'not_found') {
    // Same message for a deleted task and someone else's, so it never hints that one exists.
    return (
      <div className="task-page">
        <BackLink />
        <h1 className="task-page__title">We can&apos;t find this task</h1>
        <p className="screen__text">
          It may have been deleted. Tasks you add are only visible to you.
        </p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="task-page">
        <BackLink />
        <h1 className="visually-hidden">Personal task</h1>
        <p className="alert alert--error" role="alert">
          We couldn&apos;t load this task.
        </p>
        <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  const state = deadlineState(task, today);

  return (
    <article className="task-page">
      <BackLink />
      <header className="task-page__header">
        <div className="task-page__heading">
          <h1 className="task-page__title">{task.title}</h1>
          <span className="tag">Personal</span>
        </div>
        <p className="task-page__meta">
          <span className={`task-row__due task-row__due--${state}`}>{formatDue(task, today)}</span>
          {state === 'overdue' && <span className="chip chip--overdue">Overdue</span>}
          <span aria-hidden="true"> · </span>
          <span>Only you can see this task.</span>
        </p>
        <p className={`task-page__status task-row__status--${task.status}`}>
          <span className="task-page__status-label">Status: </span>
          <span aria-hidden="true">{STATUS_ICONS[task.status]}</span> {STATUS_LABELS[task.status]}
        </p>
      </header>

      <section className="task-page__section" aria-labelledby="task-notes-heading">
        <h2 id="task-notes-heading" className="task-page__section-title">
          Notes
        </h2>
        {task.notes ? (
          <p className="task-page__notes">{task.notes}</p>
        ) : (
          <p className="screen__text screen__text--muted">No notes.</p>
        )}
      </section>
    </article>
  );
}
