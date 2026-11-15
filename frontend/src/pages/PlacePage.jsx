import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import PlaceDetails from '../components/PlaceDetails';
import { directionsUrl } from '../checklist/places';
import { usePlace } from '../hooks/usePlace';
import { todayInHalifax } from '../utils/dates';

// Students arrive here from an Ask source chip, so Back returns to the conversation.
function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" className="link-button task-page__back place-page__back" onClick={() => navigate(-1)}>
      <span aria-hidden="true">‹ </span>Back
    </button>
  );
}

/** #57: the office a place source chip points to (Q10 Place, Q15 directions in the maps app). */
export default function PlacePage() {
  const { placeId } = useParams();
  const { status, place, retry } = usePlace(placeId);
  const [today] = useState(todayInHalifax);

  if (status === 'loading') return <Loader label="Loading the office…" />;

  if (status === 'not_found') {
    return (
      <div className="task-page">
        <BackButton />
        <h1 className="task-page__title">Office not found</h1>
        <p className="screen__text">We couldn’t find that place.</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="task-page">
        <BackButton />
        <h1 className="visually-hidden">Office</h1>
        <p className="alert alert--error" role="alert">
          We couldn’t load this office.
        </p>
        <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <article className="task-page">
      <BackButton />
      <h1 className="task-page__title">{place.name}</h1>
      <section className="task-page__place">
        <PlaceDetails place={place} today={today} />
      </section>
      <a
        className="button button--primary button--link"
        href={directionsUrl(place)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Get directions
      </a>
    </article>
  );
}
