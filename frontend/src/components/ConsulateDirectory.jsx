import { useState } from 'react';
import { ConsulateDetails } from './ConsulateSection';

// Lower case without accents, so "montreal" finds Montréal and "cote" finds Côte d'Ivoire.
function normalise(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function matches(consulate, query) {
  const wanted = normalise(query.trim());
  return (
    !wanted ||
    normalise(consulate.country_name).includes(wanted) ||
    normalise(consulate.city).includes(wanted)
  );
}

/**
 * #64: the 15 countries Group 6 named, below the student's own consulate. Each is a collapsed
 * row; tapping it shows that office's details (one at a time, so the page stays short on a
 * phone). A search
 * field narrows the 15 countries by name or city. Left out when there is nothing to list, e.g.
 * a first visit made offline.
 */
export default function ConsulateDirectory({ consulates }) {
  const [openCode, setOpenCode] = useState(null);
  const [query, setQuery] = useState('');
  if (!consulates?.length) return null;

  const shown = consulates.filter((consulate) => matches(consulate, query));

  return (
    <section
      className="emergency-section emergency-section--consulate emergency-section--consulates"
      aria-labelledby="emergency-section-consulates"
    >
      <h2 id="emergency-section-consulates" className="emergency-section__title">
        All consulates
      </h2>
      <p className="emergency-section__hint">Tap a country to see its consulate.</p>
      <div className="consulate-directory__search">
        <label className="visually-hidden" htmlFor="consulate-directory-search">
          Search countries
        </label>
        <input
          id="consulate-directory-search"
          className="field__input"
          type="search"
          placeholder="Search countries"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.length === 0 && (
        <p className="emergency-section__hint" role="status">
          No country matches “{query.trim()}”.
        </p>
      )}
      <ul className="consulate-directory">
        {shown.map((consulate) => {
          const code = consulate.country_code;
          const isOpen = openCode === code;
          const panelId = `consulate-directory-${code}`;
          return (
            <li key={code}>
              <button
                type="button"
                className="consulate-directory__row"
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                onClick={() => setOpenCode(isOpen ? null : code)}
              >
                <span className="contact__info">
                  <span className="contact__name">{consulate.country_name}</span>
                  <span className="consulate__line">{consulate.city}</span>
                </span>
                <span className="consulate-directory__chevron" aria-hidden="true" />
              </button>
              {isOpen && (
                <div id={panelId} className="consulate-directory__panel">
                  <ConsulateDetails consulate={consulate} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
