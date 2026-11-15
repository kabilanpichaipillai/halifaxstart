import { Link } from 'react-router-dom';

const SOURCE_PATHS = {
  task: (id) => `/tasks/${encodeURIComponent(id)}`,
  place: (id) => `/places/${encodeURIComponent(id)}`,
};

/** #57: one chip per task or place an answer was based on; each opens that page. */
export default function SourceChips({ sources = [] }) {
  const known = sources.filter((source) => SOURCE_PATHS[source.type]);
  if (known.length === 0) return null;
  return (
    <ul className="ask-sources" aria-label="Sources">
      {known.map((source) => (
        <li key={`${source.type}-${source.id}`}>
          <Link
            className="ask-sources__chip"
            to={SOURCE_PATHS[source.type](source.id)}
            aria-label={`Source: ${source.label}`}
          >
            {source.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
