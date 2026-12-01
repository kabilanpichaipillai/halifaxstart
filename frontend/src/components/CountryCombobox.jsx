import { useEffect, useMemo, useState } from 'react';
import COUNTRIES from '../data/countries.json';

function normalize(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Countries whose name starts with the query ("Ni" → Nicaragua, Niger, Nigeria), then those with
 * a later word that does ("korea" → North Korea, South Korea). Accents are ignored.
 */
export function matchCountries(query, countries = COUNTRIES) {
  const needle = normalize(query.trim());
  if (!needle) return [];
  const byName = [];
  const byWord = [];
  for (const country of countries) {
    const name = normalize(country.name);
    if (name.startsWith(needle)) byName.push(country);
    else if (name.split(/[\s(),'-]+/).some((word) => word.startsWith(needle))) byWord.push(country);
  }
  return [...byName, ...byWord];
}

function findExact(query) {
  const needle = normalize(query.trim());
  return COUNTRIES.find((country) => normalize(country.name) === needle);
}

/**
 * Type-ahead country picker (wireframe p. 15). The student has to pick from the list, so `value`
 * is always an ISO 3166-1 alpha-2 code, or '' while nothing is picked.
 */
export default function CountryCombobox({ id, label, value, onChange }) {
  const [query, setQuery] = useState(
    () => COUNTRIES.find((country) => country.code === value)?.name ?? '',
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => matchCountries(query), [query]);

  const listId = `${id}-list`;
  const optionId = (code) => `${id}-option-${code}`;
  const expanded = open && query.trim() !== '';
  const activeCountry = expanded ? matches[active] : undefined;

  // Keep the highlighted option visible when moving through a long list with the arrow keys.
  useEffect(() => {
    if (!activeCountry) return;
    document.getElementById(`${id}-option-${activeCountry.code}`)?.scrollIntoView?.({
      block: 'nearest',
    });
  }, [id, activeCountry]);

  function select(country) {
    setQuery(country.name);
    setOpen(false);
    onChange(country.code);
  }

  function handleChange(event) {
    setQuery(event.target.value);
    setOpen(true);
    setActive(0);
    if (value) onChange('');
  }

  function moveDown() {
    if (!open) setOpen(true);
    else setActive((index) => Math.min(index + 1, matches.length - 1));
  }

  // A key this list handles; Enter and Escape only while there is something to pick or close.
  function handleKeyDown(event) {
    const actions = {
      ArrowDown: moveDown,
      ArrowUp: () => setActive((index) => Math.max(index - 1, 0)),
      // Pick the highlighted country instead of submitting the form.
      Enter: activeCountry && (() => select(activeCountry)),
      Escape: expanded && (() => setOpen(false)),
    };
    const action = Object.hasOwn(actions, event.key) ? actions[event.key] : null;
    if (!action) return;
    event.preventDefault();
    action();
  }

  function handleBlur() {
    setOpen(false);
    // Typing a full country name counts as picking it.
    const exact = !value && findExact(query);
    if (exact) select(exact);
  }

  return (
    <div className="field combobox">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        className="field__input"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeCountry ? optionId(activeCountry.code) : undefined}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={handleBlur}
      />
      {expanded && (
        <Matches listId={listId} matches={matches} active={active} query={query} optionId={optionId} onPick={select} />
      )}
    </div>
  );
}

// The open list, or a note when nothing matches what was typed.
function Matches({ listId, matches, active, query, optionId, onPick }) {
  if (matches.length === 0) {
    return (
      <p className="field__hint" role="status">
        No countries match &ldquo;{query.trim()}&rdquo;.
      </p>
    );
  }
  return (
    <ul id={listId} className="combobox__list" role="listbox" aria-label="Countries">
      {matches.map((country, index) => (
        <li
          key={country.code}
          id={optionId(country.code)}
          role="option"
          aria-selected={index === active}
          className={index === active ? 'combobox__option combobox__option--active' : 'combobox__option'}
          // Keep focus in the input so its blur doesn't close the list before the click lands.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(country)}
        >
          {country.name}
        </li>
      ))}
    </ul>
  );
}
