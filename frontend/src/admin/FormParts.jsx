import { Link } from 'react-router-dom';

/*
 * #179: pieces the admin form pages had their own copies of. Like ListParts.jsx, nothing here imports
 * src/components (see the note there).
 */

/** list with value added, or taken out if it was there (a ticked or unticked checkbox). */
export function toggle(list, value) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/**
 * A text input for field = {name, label, type?, hint?}, with its hint and error tied to it for screen
 * readers. idPrefix keeps ids unique on the page (e.g. "place" -> place-name).
 */
export function AdminTextField({ idPrefix, field, value, error, onChange }) {
  const id = `${idPrefix}-${field.name}`;
  const describedBy = [error && `${id}-error`, field.hint && `${id}-hint`].filter(Boolean);
  return (
    <div className="admin-field">
      <label htmlFor={id}>{field.label}</label>
      <input
        id={id}
        type={field.type ?? 'text'}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy.join(' ') || undefined}
        onChange={(e) => onChange(field.name, e.target.value)}
      />
      {field.hint && (
        <span id={`${id}-hint`} className="admin-hint">
          {field.hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Save, Save & mark verified (not on a new record) and Cancel, back to cancelTo. */
export function SaveActions({ busy, isNew, onVerify, cancelTo }) {
  return (
    <div className="admin-form__actions">
      <button type="submit" className="admin-btn" disabled={busy}>
        Save
      </button>
      {!isNew && (
        <button type="button" className="admin-btn" disabled={busy} onClick={onVerify}>
          Save &amp; mark verified
        </button>
      )}
      <Link to={cancelTo} className="admin-btn admin-btn--light">
        Cancel
      </Link>
    </div>
  );
}

/** The Schools checkboxes; onChange gets the new list of ticked school ids. */
export function SchoolChecks({ schools, selected, onChange, hint }) {
  return (
    <fieldset className="admin-checks">
      <legend>Schools</legend>
      <span className="admin-hint">{hint}</span>
      {schools.map((s) => (
        <label key={s.id} className="admin-form__check">
          <input
            type="checkbox"
            checked={selected.includes(s.id)}
            onChange={() => onChange(toggle(selected, s.id))}
          />
          {s.name}
        </label>
      ))}
    </fieldset>
  );
}

/** A text input inside its label, with its error under it (the school and organisation forms). */
export function LabelledInput({ label, value, error, onChange }) {
  return (
    <label>
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} />
      {error && <span role="alert">{error}</span>}
    </label>
  );
}

/** The end of a form that saves on submit: its error, then Save (Saving… while busy) and Cancel. */
export function SaveCancel({ saving, error, cancelTo }) {
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="admin-form__actions">
        <button type="submit" className="admin-btn" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <Link to={cancelTo} className="admin-btn admin-btn--light">
          Cancel
        </Link>
      </div>
    </>
  );
}
