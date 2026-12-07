import { useEffect, useRef } from 'react';

/**
 * One Profile row (#14, wireframe p. 16): label, current value, and Edit (or Add while empty).
 * While editing, the `children` controls replace the row, with Save and Cancel below them.
 * Read-only rows have no action and show `note` in its place. `icon` (optional, #165) is drawn
 * before the label in the read view; it is decorative.
 */
export default function ProfileField({ editing = false, ...props }) {
  const { formRef, editRef } = useEditFocus(editing);
  const { onSave, onCancel } = props;

  function handleSubmit(event) {
    event.preventDefault();
    onSave();
  }

  function handleKeyDown(event) {
    // Escape cancels, unless an open calendar or country list inside used it to close itself.
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      onCancel();
    }
  }

  // Plain calls, not components, so the row keeps the same <li> when it switches mode.
  if (editing) return editForm({ ...props, formRef, onSubmit: handleSubmit, onKeyDown: handleKeyDown });
  return readRow({ ...props, editRef });
}

// Keyboard users land in the control when editing starts and back on Edit when it ends.
function useEditFocus(editing) {
  const formRef = useRef(null);
  const editRef = useRef(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    if (editing !== wasEditing.current) {
      const target = editing ? formRef.current?.querySelector('input, select, textarea') : editRef.current;
      target?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);
  return { formRef, editRef };
}

// Same columns as the read view: the control replaces the value, Save/Cancel replace Edit.
// The visible label is decorative here; the control keeps its own (visually hidden) label.
function editForm({ label, saving, onCancel, children, formRef, onSubmit, onKeyDown }) {
  return (
    <li className="profile-field profile-field--editing">
      <form
        ref={formRef}
        className="profile-field__form"
        noValidate
        onSubmit={onSubmit}
        onKeyDown={onKeyDown}
      >
        <span className="profile-field__label" aria-hidden="true">
          {label}
        </span>
        <div className="profile-field__control">{children}</div>
        <div className="profile-field__actions">
          <button type="submit" className="profile-field__edit" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="profile-field__edit profile-field__cancel"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </form>
    </li>
  );
}

function readRow({ label, value, readOnly, note, icon, saved, onEdit, editRef }) {
  return (
    <li className={readOnly ? 'profile-field profile-field--read-only' : 'profile-field'}>
      {icon && (
        <span className="profile-field__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="profile-field__label">{label}</span>
      <span className="profile-field__value">
        {value || <span className="profile-field__empty">Not set</span>}
        <span className="profile-field__saved" role="status">
          {saved ? 'Saved' : ''}
        </span>
      </span>
      {rowAction({ label, value, readOnly, note, onEdit, editRef })}
    </li>
  );
}

// A read-only row shows its note; the others Edit (or Add while empty).
function rowAction({ label, value, readOnly, note, onEdit, editRef }) {
  if (readOnly) return <span className="profile-field__note">{note}</span>;
  const action = value ? 'Edit' : 'Add';
  return (
    <button
      ref={editRef}
      type="button"
      className="profile-field__edit"
      aria-label={`${action} ${label.toLowerCase()}`}
      onClick={onEdit}
    >
      {action}
    </button>
  );
}
