import { Link } from 'react-router-dom';
import BackLink from '../components/BackToChecklist';
import DocumentList from '../components/DocumentList';
import Loader from '../components/Loader';
import PlaceDetails from '../components/PlaceDetails';
import StatusSelector from '../components/StatusSelector';
import { deadlineState, effectiveGroup, formatDue, formatMinutes, formatShortDate, GROUPS } from '../checklist/rules';

/*
 * #180: the parts of the task page (#18, wireframe p. 23), moved out of pages/TaskPage.jsx so the
 * page is short and src/pages and src/components do not grow (God component). Markup as before.
 */

export function Section({ id, title, children }) {
  return (
    <section className="task-page__section" aria-labelledby={id}>
      <h2 id={id} className="task-page__section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

// #20 (wireframe p. 24): every unfinished prerequisite, as links.
export function LockedBanner({ blockers }) {
  return (
    <div className="task-page__locked" role="note">
      <svg className="task-page__locked-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <path
          d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <span>
        <strong>You need to finish {blockers.length === 1 ? 'this' : 'these'} first: </strong>
        {blockers.map((blocker, index) => (
          <span key={blocker.id}>
            {index > 0 && ', '}
            <Link className="task-page__locked-link" to={`/tasks/${blocker.id}`}>
              {blocker.title}
            </Link>
          </span>
        ))}
      </span>
    </div>
  );
}

// #61: " Unlocked: Open a bank account, File your taxes." with each title a link to its task.
function UnlockedLinks({ tasks }) {
  return (
    <>
      {' Unlocked: '}
      {tasks.map((item, index) => (
        <span key={item.id}>
          {index > 0 && ', '}
          <Link className="link" to={`/tasks/${item.id}`}>
            {item.title}
          </Link>
        </span>
      ))}
      .
    </>
  );
}

/** Loading, not on this student's checklist (#19), or failed: the page shows only that. */
export function TaskLoadState({ status, retry }) {
  if (status === 'loading') {
    return (
      <div className="task-page">
        <BackLink />
        <Loader label="Loading the task…" />
      </div>
    );
  }
  if (status === 'not_found') {
    // #19: never show the details of a task meant for another school or student type.
    return (
      <div className="task-page">
        <BackLink />
        <h1 className="task-page__title">This task isn&apos;t on your checklist</h1>
        <p className="screen__text">
          It may be for another school or student type. If your school or student type is wrong, you can
          change it in your profile.
        </p>
        <Link className="button button--secondary button--link checklist__retry" to="/profile">
          Check my profile
        </Link>
      </div>
    );
  }
  return (
    <div className="task-page">
      <BackLink />
      <h1 className="visually-hidden">Task</h1>
      <p className="alert alert--error" role="alert">
        We couldn&apos;t load this task.
      </p>
      <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
        Retry
      </button>
    </div>
  );
}

function TaskMeta({ task, today }) {
  const state = deadlineState(task, today);
  const time = formatMinutes(task.estimated_time_minutes);
  const group = GROUPS.find((item) => item.key === effectiveGroup(task, today));
  return (
    <p className="task-page__meta">
      {state === 'overdue' && <span className="chip chip--overdue">Overdue</span>}
      <span className={`task-row__due task-row__due--${state}`}>{formatDue(task, today)}</span>
      {time && <span className="task-page__meta-item">About {time}</span>}
      {group && <span className="task-page__meta-item">{group.label}</span>}
    </p>
  );
}

// Always in the page (empty when there is nothing to say), so screen readers hear each new message.
function StatusMessage({ message, undoButton, onUndo }) {
  if (!message) return <div className="checklist__notice" role="status" />;
  return (
    <div className={`alert alert--${message.kind} task-page__status-message`} role="status">
      {message.text}
      {message.unlocked?.length > 0 && <UnlockedLinks tasks={message.unlocked} />}
      {message.undo && (
        <>
          {' '}
          <button
            ref={undoButton}
            type="button"
            className="link-button task-page__undo"
            onClick={() => onUndo(message.undo)}
          >
            Undo
          </button>
        </>
      )}
    </div>
  );
}

/** Title, lead, deadline and time, then the status selector, Mark done and its message. */
export function TaskHeader({ task, today, status }) {
  return (
    <header className="task-page__header">
      <h1 className="task-page__title">{task.title}</h1>
      {task.short_description && <p className="task-page__lead">{task.short_description}</p>}
      <TaskMeta task={task} today={today} />
      <div className="task-page__status-row">
        <StatusSelector value={task.status} isApplication={task.is_application} onChange={status.changeStatus} />
        {task.status !== 'done' && (
          <button type="button" className="button button--primary task-page__mark-done" onClick={status.markDone}>
            Mark done
          </button>
        )}
      </div>
      <StatusMessage message={status.statusMessage} undoButton={status.undoButton} onUndo={status.undoMarkDone} />
    </header>
  );
}

// Every task says where its information came from and when it was last checked.
function SourceLine({ task, today }) {
  return (
    <p className="task-page__source">
      {task.source_url ? (
        <>
          Source:{' '}
          <a className="link" href={task.source_url} target="_blank" rel="noreferrer">
            {new URL(task.source_url).hostname}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </>
      ) : (
        'Source: not given yet'
      )}
      {' · '}
      {task.last_verified_at ? `Last checked ${formatShortDate(task.last_verified_at, today)}` : 'Not checked yet'}
    </p>
  );
}

/** The documents to bring, tickable (shared with the visit pack); nothing when the task needs none. */
export function DocumentsSection({ task, tickError, onToggle }) {
  if (task.required_documents.length === 0) return null;
  return (
    <Section id="task-documents-heading" title="Bring these documents">
      <DocumentList
        documents={task.required_documents}
        ticked={task.ticked_documents ?? []}
        onToggle={onToggle}
        error={tickError}
      />
    </Section>
  );
}

export function OfficialLinks({ task, today }) {
  return (
    <Section id="task-links-heading" title="Official links">
      {task.official_links.length > 0 ? (
        <ul className="task-page__plain-list">
          {task.official_links.map((officialLink) => (
            <li key={officialLink.url}>
              <a className="link" href={officialLink.url} target="_blank" rel="noreferrer">
                {officialLink.label}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="screen__text screen__text--muted">No official links for this task.</p>
      )}
      <SourceLine task={task} today={today} />
    </Section>
  );
}

// Q10: office details come from the Place linked to the task.
function WhereToGo({ place, today }) {
  return (
    <aside className="task-page__place" aria-labelledby="task-place-heading">
      <h2 id="task-place-heading" className="task-page__section-title">
        Where to go
      </h2>
      <PlaceDetails place={place} today={today} showName />
    </aside>
  );
}

/** The office (#55: with Prepare my visit) and the guide button, for tasks that have them. */
export function TaskSide({ task, today, guideStarted }) {
  return (
    <div className="task-page__side">
      {task.place && <WhereToGo place={task.place} today={today} />}
      {task.place && (
        <Link className="button button--secondary button--link" to={`/tasks/${task.id}/visit`}>
          Prepare my visit
        </Link>
      )}
      {/* Only tasks with a guide (for now just SIN); "Continue guide" once started (p. 30). */}
      {task.has_guide && (
        <Link className="button button--primary button--link" to={`/tasks/${task.id}/guide`}>
          {guideStarted ? 'Continue guide' : 'Start guided application'}
        </Link>
      )}
    </div>
  );
}
