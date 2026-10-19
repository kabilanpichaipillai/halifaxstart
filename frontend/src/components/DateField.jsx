import { useEffect, useRef, useState } from 'react';
import Calendar from './Calendar';

function CalendarIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Date input (wireframes pp. 12–13): type DD/MM/YYYY or pick from the calendar button. `value` is
 * the typed text; `selected` is the valid ISO date (or '') shown as chosen in the calendar.
 */
export default function DateField({
  id,
  label,
  value,
  error,
  selected,
  today,
  isSelectable,
  onChange,
  onBlur,
  onPick,
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const toggleRef = useRef(null);
  const calendarId = `${id}-calendar`;
  const errorId = error ? `${id}-error` : undefined;

  // Tapping anywhere outside the field closes the calendar.
  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event) {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  function close() {
    setOpen(false);
    toggleRef.current?.focus();
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="field" ref={wrapperRef} onKeyDown={handleKeyDown}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="date-field">
        <input
          id={id}
          type="text"
          className={error ? 'field__input field__input--error' : 'field__input'}
          placeholder="DD/MM/YYYY"
          autoComplete="off"
          value={value}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
        />
        <button
          ref={toggleRef}
          type="button"
          className="date-field__toggle"
          aria-label={open ? 'Close calendar' : 'Open calendar'}
          aria-expanded={open}
          aria-controls={calendarId}
          onClick={() => setOpen((isOpen) => !isOpen)}
        >
          <CalendarIcon />
        </button>
      </div>
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
      {open && (
        <Calendar
          id={calendarId}
          selected={selected}
          today={today}
          isSelectable={isSelectable}
          onSelect={(iso) => {
            onPick(iso);
            close();
          }}
        />
      )}
    </div>
  );
}
