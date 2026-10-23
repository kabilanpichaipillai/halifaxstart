import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BackLink from '../components/BackToChecklist';
import { STATUS_ICONS } from '../components/TaskRow';
import { useTask } from '../hooks/usePersonalTask';
import {
  deadlineState,
  effectiveGroup,
  formatDue,
  formatMinutes,
  formatShortDate,
  GROUPS,
  STATUS_LABELS,
} from '../checklist/rules';
import { hoursToday, upcomingClosures } from '../checklist/places';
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
      <strong>You need to finish {blockers.length === 1 ? 'this' : 'these'} first: </strong>
      {blockers.map((blocker, index) => (
        <span key={blocker.id}>
          {index > 0 && ', '}
          <Link className="task-page__locked-link" to={`/tasks/${blocker.id}`}>
            {blocker.title}
          </Link>
        </span>
      ))}
    </div>
  );
}

// Q10: office details come from the Place linked to the task.
function WhereToGo({ place, today }) {
  const closures = upcomingClosures(place, today);
  return (
    <aside className="task-page__place" aria-labelledby="task-place-heading">
      <h2 id="task-place-heading" className="task-page__section-title">
        Where to go
      </h2>
      <dl className="task-page__place-list">
        <dt>Office</dt>
        <dd>{place.name}</dd>
        <dt>Address</dt>
        <dd>{place.address}</dd>
        {place.phone && (
          <>
            <dt>Phone</dt>
            <dd>
              <a className="link" href={`tel:${place.phone.replace(/[^\d+]/g, '')}`}>
                {place.phone}
              </a>
            </dd>
          </>
        )}
        <dt>Hours today</dt>
        <dd>{hoursToday(place, today)}</dd>
        <dt>Holiday closures</dt>
        <dd>
          {closures.length ? (
            <ul className="task-page__plain-list">
              {closures.map((closure) => (
                <li key={closure.date}>{closure.label}</li>
              ))}
            </ul>
          ) : (
            'None coming up'
          )}
        </dd>
      </dl>
    </aside>
  );
}

/**
 * #18 Task page (wireframe p. 23, layout from the PRD, Q14). Shows the details only for now: the
 * status is shown as text; the status selector, Mark done with Undo, ticking documents and
 * Start guided application come later.
 */
export default function TaskPage() {
  const { taskId } = useParams();
  const { status, task, retry } = useTask(taskId);
  const [today] = useState(todayInHalifax);

  if (status === 'loading') {
    return (
      <div className="task-page">
        <BackLink />
        <p className="screen__text screen__text--muted" role="status">
          Loading the task…
        </p>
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
    <article className={task.place ? 'task-page task-page--with-place' : 'task-page'}>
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
          <p className={`task-page__status task-row__status--${task.status}`}>
            <span className="task-page__status-label">Status: </span>
            <span aria-hidden="true">{STATUS_ICONS[task.status]}</span> {STATUS_LABELS[task.status]}
          </p>
        </header>

        <Section id="task-what-heading" title="What to do">
          <p className="task-page__notes">{task.full_description}</p>
        </Section>

        {task.required_documents.length > 0 && (
          <Section id="task-documents-heading" title="Bring these documents">
            <ul className="task-page__documents">
              {task.required_documents.map((document) => (
                <li key={document}>{document}</li>
              ))}
            </ul>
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

      {task.place && <WhereToGo place={task.place} today={today} />}
    </article>
  );
}
