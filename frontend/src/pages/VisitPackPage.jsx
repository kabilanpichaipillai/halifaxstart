import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { checklistApi } from '../api';
import DocumentList from '../components/DocumentList';
import Loader from '../components/Loader';
import { useVisitPack } from '../hooks/useVisitPack';
import { dayHoursText, transitDirectionsUrl, waitText } from '../checklist/visit';

function BackToTask({ taskId }) {
  return (
    <Link className="link task-page__back visit-pack__screen-only" to={`/tasks/${taskId}`}>
      <span aria-hidden="true">‹ </span>Back to the task
    </Link>
  );
}

function Section({ id, title, children }) {
  return (
    <section className="task-page__section visit-pack__section" aria-labelledby={id}>
      <h2 id={id} className="task-page__section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

function WhereToGo({ place, directions }) {
  return (
    <Section id="visit-where" title="Where to go">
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
        {waitText(place.typical_wait_minutes) && (
          <>
            <dt>Typical wait</dt>
            <dd>{waitText(place.typical_wait_minutes)}</dd>
          </>
        )}
      </dl>
      {/* Q15: directions open the phone's maps app, by bus. */}
      <a
        className="button button--secondary button--link visit-pack__screen-only"
        href={transitDirectionsUrl(directions)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Get directions
      </a>
      {directions.from_campus && (
        <p className="screen__text visit-pack__hint">Directions start from {directions.origin}.</p>
      )}
      {/* #15: the address itself stays out of the page text; it is only in the maps link. */}
      {directions.origin && !directions.from_campus && (
        <p className="screen__text visit-pack__hint">Directions start from your saved address.</p>
      )}
    </Section>
  );
}

function OpeningHours({ today, tomorrow }) {
  return (
    <Section id="visit-hours" title="Opening hours">
      <dl className="task-page__place-list">
        <dt>Today</dt>
        <dd>{dayHoursText(today)}</dd>
        <dt>Tomorrow</dt>
        <dd>{dayHoursText(tomorrow)}</dd>
      </dl>
    </Section>
  );
}

/**
 * #55 "Prepare my visit" (Q15): one printable page for an office visit. Documents to bring
 * (ticks shared with the task page), the office with tap-to-dial and bus directions, today's and
 * tomorrow's hours in Halifax time (holidays applied), the typical wait and the official link.
 * The browser's print dialog saves it as a PDF.
 */
export default function VisitPackPage() {
  const { taskId } = useParams();
  const { status, pack, retry, updatePack } = useVisitPack(taskId);
  const [tickError, setTickError] = useState(false);

  function setTicked(document, ticked) {
    updatePack((current) => {
      const others = current.ticked_documents.filter((name) => name !== document);
      return { ...current, ticked_documents: ticked ? [...others, document] : others };
    });
  }

  async function toggleDocument(document, ticked) {
    setTicked(document, ticked);
    setTickError(false);
    try {
      await checklistApi.setDocumentTick(pack.task_id, document, ticked);
    } catch {
      setTicked(document, !ticked);
      setTickError(true);
    }
  }

  if (status === 'loading') return <Loader label="Loading your visit…" />;

  if (status === 'not_found') {
    return (
      <div className="task-page">
        <BackToTask taskId={taskId} />
        <h1 className="task-page__title">No visit to prepare</h1>
        <p className="screen__text">This task has no office to visit.</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="task-page">
        <BackToTask taskId={taskId} />
        <h1 className="visually-hidden">Prepare my visit</h1>
        <p className="alert alert--error" role="alert">
          We couldn’t load your visit.
        </p>
        <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <article className="task-page visit-pack">
      <BackToTask taskId={pack.task_id} />
      <h1 className="task-page__title">Prepare my visit</h1>
      <p className="task-page__lead">{pack.title}</p>

      <Section id="visit-bring" title="What to bring">
        {pack.required_documents.length ? (
          <DocumentList
            documents={pack.required_documents}
            ticked={pack.ticked_documents}
            onToggle={toggleDocument}
            error={tickError}
          />
        ) : (
          <p className="screen__text">Nothing to bring for this visit.</p>
        )}
      </Section>

      <WhereToGo place={pack.place} directions={pack.directions} />
      <OpeningHours today={pack.today} tomorrow={pack.tomorrow} />

      {pack.official_url && (
        <p className="visit-pack__official">
          <a className="link" href={pack.official_url} target="_blank" rel="noopener noreferrer">
            Official page
          </a>
          <span className="visit-pack__print-only"> {pack.official_url}</span>
        </p>
      )}

      <button
        type="button"
        className="button button--primary visit-pack__screen-only"
        onClick={() => window.print()}
      >
        Print or save as PDF
      </button>
    </article>
  );
}
