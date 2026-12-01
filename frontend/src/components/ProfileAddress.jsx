import { useEffect, useRef, useState } from 'react';
import { addressApi } from '../api';
import { addressError, wantsSuggestions } from '../validation/address';
import { UNPROCESSABLE } from '../api/statusCodes';

export const NO_ADDRESS = "I don't have an address yet";
export const HELPER = 'Used to find the nearest office and directions. Never shown to anyone else.';
// Wait for a pause in typing, so the search isn't called on every key.
export const SUGGEST_DELAY_MS = 250;
const SAVE_FAILED = "We couldn't save your address. Please try again.";
const CLEAR_FAILED = "We couldn't clear your address. Please try again.";
const LIST_ID = 'profile-address-list';
const optionId = (index) => `profile-address-option-${index}`;

/** #15: the optional address on Profile. Never required: the app works the same without it. */
export default function ProfileAddress() {
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searchedFor, setSearchedFor] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // The suggestion just picked: it is already an address, so it isn't searched again.
  const picked = useRef(null);

  async function load() {
    setLoading(true);
    setLoadFailed(false);
    try {
      setSaved(await addressApi.getAddress());
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const text = query.trim();
    if (!wantsSuggestions(query) || text === picked.current) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      // A failed search just gives no suggestions; the typed address can still be saved.
      const found = await addressApi.suggestAddresses(text).catch(() => []);
      if (!current) return;
      setSuggestions(found);
      setSearchedFor(text);
      setActive(-1);
    }, SUGGEST_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  const typed = query.trim();
  const showResults = open && wantsSuggestions(query) && searchedFor === typed;
  const listed = showResults && suggestions.length > 0;

  function pick(label) {
    picked.current = label;
    setQuery(label);
    setOpen(false);
    setSuggestions([]);
  }

  function handleChange(event) {
    picked.current = null;
    setQuery(event.target.value);
    setOpen(true);
    setError('');
    setNotice('');
  }

  function handleKeyDown(event) {
    if (!listed) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && active >= 0) {
      // Pick the highlighted address instead of saving what is typed so far.
      event.preventDefault();
      pick(suggestions[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    const problem = addressError(query);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      setSaved(await addressApi.saveAddress(typed));
      setQuery('');
      setSuggestions([]);
      setNotice('Address saved.');
    } catch (failure) {
      setError(failure?.status === UNPROCESSABLE && failure.message ? failure.message : SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    setError('');
    try {
      await addressApi.clearAddress();
      setSaved(null);
      setNotice('Address cleared.');
    } catch {
      setError(CLEAR_FAILED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="profile-address" aria-labelledby="profile-address-heading">
      <h2 className="profile-home__section" id="profile-address-heading">
        Address
      </h2>
      <p className="field__hint">{HELPER}</p>

      {loading && <p className="profile-address__loading">Loading your address…</p>}

      {!loading && loadFailed && (
        <p className="profile-address__error">
          We couldn&apos;t load your address.{' '}
          <button type="button" className="link-button" onClick={load}>
            Retry
          </button>
        </p>
      )}

      {!loading && !loadFailed && saved && (
        <section className="profile-address__card" aria-label="Your address">
          <p className="profile-address__text">{saved}</p>
          <button
            type="button"
            className="button button--secondary profile-address__clear"
            onClick={handleClear}
            disabled={busy}
          >
            Clear
          </button>
        </section>
      )}

      {!loading && !loadFailed && !saved && (
        <form className="profile-address__form" onSubmit={handleSave} noValidate>
          <p className="profile-address__empty">{NO_ADDRESS}</p>
          <div className="field combobox">
            <label className="field__label" htmlFor="profile-address">
              Address
            </label>
            <input
              id="profile-address"
              type="text"
              className="field__input"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={listed}
              aria-controls={LIST_ID}
              aria-activedescendant={listed && active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              placeholder="Start typing your street address"
              value={query}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
            />
            {listed && (
              <ul
                id={LIST_ID}
                className="combobox__list"
                role="listbox"
                aria-label="Address suggestions"
              >
                {suggestions.map((label, index) => (
                  <li
                    key={label}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    className={
                      index === active
                        ? 'combobox__option combobox__option--active'
                        : 'combobox__option'
                    }
                    // Keep focus in the input so its blur doesn't close the list first.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(label)}
                  >
                    {label}
                  </li>
                ))}
              </ul>
            )}
            {showResults && suggestions.length === 0 && (
              <p className="field__hint">No suggestions. You can save the address as you typed it.</p>
            )}
          </div>
          <button type="submit" className="button button--primary" disabled={busy}>
            Save address
          </button>
        </form>
      )}

      {error && (
        <p className="profile-address__error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="profile-address__notice" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
