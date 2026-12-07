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

// #180: the address on file, with Retry when it could not be loaded.
function useSavedAddress() {
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState(null);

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

  return { loading, loadFailed, saved, setSaved, load };
}

// Suggestions for what is typed, after a pause; `picked` is the suggestion just chosen, which is
// already an address, so it isn't searched again.
function useAddressSuggestions(query, picked) {
  const [suggestions, setSuggestions] = useState([]);
  const [searchedFor, setSearchedFor] = useState(null);
  const [active, setActive] = useState(-1);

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
  }, [query, picked]);

  return { suggestions, setSuggestions, searchedFor, active, setActive };
}

// What each key does while the list is open. Enter picks the highlighted address (instead of saving
// what is typed so far); it does nothing when none is highlighted.
const KEY_ACTIONS = {
  ArrowDown: ({ setActive, count }) => setActive((index) => Math.min(index + 1, count - 1)),
  ArrowUp: ({ setActive }) => setActive((index) => Math.max(index - 1, 0)),
  Enter: ({ active, pickActive }) => (active >= 0 ? pickActive() : false),
  Escape: ({ close }) => close(),
};

function SuggestionList({ suggestions, active, onPick }) {
  return (
    <ul id={LIST_ID} className="combobox__list" role="listbox" aria-label="Address suggestions">
      {suggestions.map((label, index) => (
        <li
          key={label}
          id={optionId(index)}
          role="option"
          aria-selected={index === active}
          className={index === active ? 'combobox__option combobox__option--active' : 'combobox__option'}
          // Keep focus in the input so its blur doesn't close the list first.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(label)}
        >
          {label}
        </li>
      ))}
    </ul>
  );
}

function SavedAddress({ saved, busy, onClear }) {
  return (
    <section className="profile-address__card" aria-label="Your address">
      <p className="profile-address__text">{saved}</p>
      <button
        type="button"
        className="button button--secondary profile-address__clear"
        onClick={onClear}
        disabled={busy}
      >
        Clear
      </button>
    </section>
  );
}

function AddressForm({ query, listed, showResults, search, busy, handlers }) {
  return (
    <form className="profile-address__form" onSubmit={handlers.onSave} noValidate>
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
          aria-activedescendant={listed && search.active >= 0 ? optionId(search.active) : undefined}
          autoComplete="off"
          placeholder="Start typing your street address"
          value={query}
          onChange={handlers.onChange}
          onKeyDown={handlers.onKeyDown}
          onFocus={handlers.onFocus}
          onBlur={handlers.onBlur}
        />
        {listed && <SuggestionList suggestions={search.suggestions} active={search.active} onPick={handlers.onPick} />}
        {showResults && search.suggestions.length === 0 && (
          <p className="field__hint">No suggestions. You can save the address as you typed it.</p>
        )}
      </div>
      <button type="submit" className="button button--primary" disabled={busy}>
        Save address
      </button>
    </form>
  );
}

function AddressBody({ address, form }) {
  if (address.loading) return <p className="profile-address__loading">Loading your address…</p>;
  if (address.loadFailed) {
    return (
      <p className="profile-address__error">
        We couldn&apos;t load your address.{' '}
        <button type="button" className="link-button" onClick={address.load}>
          Retry
        </button>
      </p>
    );
  }
  if (address.saved) return <SavedAddress saved={address.saved} busy={form.busy} onClear={form.handlers.onClear} />;
  return <AddressForm {...form} />;
}

/** #15: the optional address on Profile. Never required: the app works the same without it. */
export default function ProfileAddress() {
  const address = useSavedAddress();
  const [query, setQuery] = useState('');
  const picked = useRef(null);
  const search = useAddressSuggestions(query, picked);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const typed = query.trim();
  const showResults = open && wantsSuggestions(query) && search.searchedFor === typed;
  const listed = showResults && search.suggestions.length > 0;

  function pick(label) {
    picked.current = label;
    setQuery(label);
    setOpen(false);
    search.setSuggestions([]);
  }

  function onChange(event) {
    picked.current = null;
    setQuery(event.target.value);
    setOpen(true);
    setError('');
    setNotice('');
  }

  function onKeyDown(event) {
    const action = listed && KEY_ACTIONS[event.key];
    if (!action) return;
    const context = {
      setActive: search.setActive,
      count: search.suggestions.length,
      active: search.active,
      pickActive: () => pick(search.suggestions[search.active]),
      close: () => setOpen(false),
    };
    if (action(context) !== false) event.preventDefault();
  }

  async function onSave(event) {
    event.preventDefault();
    const problem = addressError(query);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      address.setSaved(await addressApi.saveAddress(typed));
      setQuery('');
      search.setSuggestions([]);
      setNotice('Address saved.');
    } catch (failure) {
      setError(failure?.status === UNPROCESSABLE && failure.message ? failure.message : SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function onClear() {
    setBusy(true);
    setError('');
    try {
      await addressApi.clearAddress();
      address.setSaved(null);
      setNotice('Address cleared.');
    } catch {
      setError(CLEAR_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const handlers = {
    onSave,
    onClear,
    onChange,
    onKeyDown,
    onPick: pick,
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
  };
  return (
    <section className="profile-address" aria-labelledby="profile-address-heading">
      <h2 className="profile-home__section" id="profile-address-heading">
        Address
      </h2>
      <p className="field__hint">{HELPER}</p>

      <AddressBody address={address} form={{ query, listed, showResults, search, busy, handlers }} />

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
