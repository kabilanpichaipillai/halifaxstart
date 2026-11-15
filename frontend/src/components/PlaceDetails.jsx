import { hoursToday, upcomingClosures } from '../checklist/places';

/**
 * Office details of a Place (Q10: the single source of truth for offices): address, tap-to-dial
 * phone, today's hours and coming holiday closures. Used by the task page's "Where to go" (#18)
 * and the place page a source chip opens (#57). `showName` adds the office name as the first row.
 */
export default function PlaceDetails({ place, today, showName = false }) {
  const closures = upcomingClosures(place, today);
  return (
    <dl className="task-page__place-list">
      {showName && (
        <>
          <dt>Office</dt>
          <dd>{place.name}</dd>
        </>
      )}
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
  );
}
