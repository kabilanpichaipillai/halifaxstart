import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { checklistApi } from '../api';
import BackLink from '../components/BackToChecklist';
import StatusSelector from '../components/StatusSelector';
import Loader from '../components/Loader';
import PlaceDetails from '../components/PlaceDetails';
import ReportProblem from '../components/ReportProblem';
import TaskFeedback from '../components/TaskFeedback';
import { useTask } from '../hooks/usePersonalTask';
import { useGuideStarted } from '../hooks/useGuideStarted';
import {
  deadlineState,
  effectiveGroup,
  formatDue,
  formatMinutes,
  formatShortDate,
  GROUPS,
  STATUS_LABELS,
} from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

function Section({ id, title, children }) {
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
function LockedBanner({ blockers }) {
  return (
    <div className="task-page__locked" role="note">
      <svg
        className="task-page__locked-icon"
        viewBox="0 0 16 16"
        width="16"
        height="16"
        aria-hidden="true"
      >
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

const titles = (tasks) => tasks.map((item) => item.title).join(', ');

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

// #18: the student ticks off each document as they get it ready; ticks are saved for them.
function DocumentList({ documents, ticked, onToggle, error }) {
  return (
    <>
      <ul className="task-page__documents">
        {documents.map((document) => (
          <li key={document}>
            <label className="checkbox">
              <input
                type="checkbox"
                className="checkbox__input"
                checked={ticked.includes(document)}
                onChange={(event) => onToggle(document, event.target.checked)}
              />
              {document}
            </label>
          </li>
        ))}
      </ul>
      <p
        className={error ? 'alert alert--error task-page__status-message' : 'checklist__notice'}
        role="status"
      >
        {error && "We couldn't save that tick. Please try again."}
      </p>
    </>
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

/**
 * #18 Task page (wireframe p. 23, layout from the PRD, Q14), with the #21 status selector, Mark
 * done with Undo and tickable documents.
 */
export default function TaskPage() {
  const { taskId } = useParams();
  const { status, task, retry, updateTask } = useTask(taskId);
  const guideStarted = useGuideStarted(task);
  const [today] = useState(todayInHalifax);
  // { kind: 'success' | 'warning' | 'error', text } under the selector, or null.
  const [statusMessage, setStatusMessage] = useState(null);
  // Only the newest change may show its result, if the student clicks quickly.
  const latestChange = useRef(0);
  const undoButton = useRef(null);
  const [tickError, setTickError] = useState(false);

  // Mark done hides itself, so keyboard focus moves to Undo instead of being lost.
  useEffect(() => {
    if (statusMessage?.undo) undoButton.current?.focus();
  }, [statusMessage]);

  function setTicked(document, ticked) {
    updateTask((current) => {
      const others = (current.ticked_documents ?? []).filter((name) => name !== document);
      return { ...current, ticked_documents: ticked ? [...others, document] : others };
    });
  }

  async function toggleDocument(document, ticked) {
    setTicked(document, ticked);
    setTickError(false);
    try {
      await checklistApi.setDocumentTick(task.id, document, ticked);
    } catch {
      // Only this document goes back, so other ticks still on their way are kept.
      setTicked(document, !ticked);
      setTickError(true);
    }
  }

  // Shows `next` at once and saves it; puts the old status back if saving fails. Returns the
  // server's answer, or null when it failed or a newer change has overtaken it.
  async function saveStatus(next) {
    const previous = task.status;
    const change = ++latestChange.current;
    updateTask((current) => ({ ...current, status: next }));
    setStatusMessage(null);
    let result;
    try {
      result = await checklistApi.updateTaskStatus(task.id, next);
    } catch {
      if (change !== latestChange.current) return null;
      updateTask((current) => ({ ...current, status: previous }));
      setStatusMessage({ kind: 'error', text: "We couldn't save that. Please try again." });
      return null;
    }
    return change === latestChange.current ? result : null;
  }

  // #20: allowed, but gently say what is still unfinished.
  const unfinishedNames = () => task.blocked_by.map((blocker) => blocker.title).join(', ');

  async function changeStatus(next) {
    if (!(await saveStatus(next))) return;
    setStatusMessage(
      task.locked && next !== 'not_started'
        ? { kind: 'warning', text: `Saved. You haven't finished ${unfinishedNames()} yet.` }
        : { kind: 'success', text: `Status saved: ${STATUS_LABELS[next]}.` },
    );
  }

  // Wireframe p. 23: Mark done shows a short message with Undo.
  async function markDone() {
    const previous = task.status;
    const result = await saveStatus('done');
    if (!result) return;
    const unlocked = result.unlocked ?? [];
    const parts = ['Marked as done.'];
    if (task.locked) parts.push(`You haven't finished ${unfinishedNames()} yet.`);
    setStatusMessage({
      kind: task.locked ? 'warning' : 'success',
      text: parts.join(' '),
      // #61: shown after the text as "Unlocked: <links>." so each task opens from here.
      unlocked,
      undo: { previous, unlocked },
    });
  }

  // Undo puts the status back; locks follow from the statuses, so whatever Mark done unlocked is
  // locked again.
  async function undoMarkDone({ previous, unlocked }) {
    if (!(await saveStatus(previous))) return;
    const parts = [`Undone. Status is back to ${STATUS_LABELS[previous]}.`];
    if (unlocked.length) parts.push(`Locked again: ${titles(unlocked)}.`);
    setStatusMessage({ kind: 'success', text: parts.join(' ') });
  }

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
          It may be for another school or student type. If your school or student type is wrong,
          you can change it in your profile.
        </p>
        <Link className="button button--secondary button--link checklist__retry" to="/profile">
          Check my profile
        </Link>
      </div>
    );
  }

  if (status === 'error') {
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

  const state = deadlineState(task, today);
  const time = formatMinutes(task.estimated_time_minutes);
  const group = GROUPS.find((item) => item.key === effectiveGroup(task, today));

  return (
    <article
      className={task.place || task.has_guide ? 'task-page task-page--with-place' : 'task-page'}
    >
      <BackLink />
      {task.locked && <LockedBanner blockers={task.blocked_by} />}

      <div className="task-page__main">
        <header className="task-page__header">
          <h1 className="task-page__title">{task.title}</h1>
          {task.short_description && (
            <p className="task-page__lead">{task.short_description}</p>
          )}
          <p className="task-page__meta">
            {state === 'overdue' && <span className="chip chip--overdue">Overdue</span>}
            <span className={`task-row__due task-row__due--${state}`}>{formatDue(task, today)}</span>
            {time && <span className="task-page__meta-item">About {time}</span>}
            {group && <span className="task-page__meta-item">{group.label}</span>}
          </p>
          <div className="task-page__status-row">
            <StatusSelector
              value={task.status}
              isApplication={task.is_application}
              onChange={changeStatus}
            />
            {task.status !== 'done' && (
              <button
                type="button"
                className="button button--primary task-page__mark-done"
                onClick={markDone}
              >
                Mark done
              </button>
            )}
          </div>
          <div
            className={
              statusMessage
                ? `alert alert--${statusMessage.kind} task-page__status-message`
                : 'checklist__notice'
            }
            role="status"
          >
            {statusMessage?.text}
            {statusMessage?.unlocked?.length > 0 && (
              <UnlockedLinks tasks={statusMessage.unlocked} />
            )}
            {statusMessage?.undo && (
              <>
                {' '}
                <button
                  ref={undoButton}
                  type="button"
                  className="link-button task-page__undo"
                  onClick={() => undoMarkDone(statusMessage.undo)}
                >
                  Undo
                </button>
              </>
            )}
          </div>
        </header>

        <Section id="task-what-heading" title="What to do">
          <p className="task-page__notes">{task.full_description}</p>
        </Section>

        {task.required_documents.length > 0 && (
          <Section id="task-documents-heading" title="Bring these documents">
            <DocumentList
              documents={task.required_documents}
              ticked={task.ticked_documents ?? []}
              onToggle={toggleDocument}
              error={tickError}
            />
          </Section>
        )}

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
          {/* Every task says where its information came from and when it was last checked. */}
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
            {task.last_verified_at
              ? `Last checked ${formatShortDate(task.last_verified_at, today)}`
              : 'Not checked yet'}
          </p>
        </Section>
      </div>

      {(task.place || task.has_guide) && (
        <div className="task-page__side">
          {task.place && <WhereToGo place={task.place} today={today} />}
          {/* Only tasks with a guide (for now just SIN); "Continue guide" once started (p. 30). */}
          {task.has_guide && (
            <Link
              className="button button--primary button--link"
              to={`/tasks/${task.id}/guide`}
            >
              {guideStarted ? 'Continue guide' : 'Start guided application'}
            </Link>
          )}
        </div>
      )}

      {/* #59: last on the page, after the office too. Keyed so another task starts fresh. */}
      <TaskFeedback key={task.id} taskId={task.id} />
      {/* #111: the very last thing on the page (task-page anatomy, PRD Q14). */}
      <ReportProblem key={`report-${task.id}`} taskId={task.id} />
    </article>
  );
}
