import { useEffect, useRef, useState } from 'react';
import DateField from './DateField';
import TextField from './TextField';
import { formatDisplayDate, parseDisplayDate, todayInHalifax } from '../utils/dates';
import { NOTES_MAX_LENGTH, validatePersonalTask } from '../validation/personalTask';

const TITLE_ID = 'add-task-title';
const DATE_ID = 'add-task-due-date';
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * #21 Add a task (wireframe p. 22): opens on top of the checklist. Title is required; due date
 * (same calendar as onboarding) and notes are optional. `onAdd(values)` saves the task and may
 * throw; the form then stays open with what was typed.
 */
export default function AddTaskDialog({ onAdd, onClose }) {
  const [today] = useState(todayInHalifax);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    document.getElementById(TITLE_ID)?.focus();
    // The checklist behind shouldn't scroll while the form is open.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  function handleKeyDown(event) {
    // The date field uses Escape first to close its calendar.
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      if (!saving) onClose();
      return;
    }
    // Keep Tab inside the dialog.
    if (event.key === 'Tab') {
      const nodes = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      const first = nodes[0];
      const last = nodes.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function changeTitle(event) {
    setTitle(event.target.value);
    if (errors.title) setErrors((previous) => ({ ...previous, title: undefined }));
  }

  function changeDueDate(text) {
    setDueDate(text);
    if (errors.dueDate) setErrors((previous) => ({ ...previous, dueDate: undefined }));
  }

  // Like onboarding: only complain about the date once the student leaves the field.
  function checkDueDate() {
    const { errors: found } = validatePersonalTask({ title: 'x', dueDate, notes: '' });
    setErrors((previous) => ({ ...previous, dueDate: found.dueDate }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const { values, errors: found } = validatePersonalTask({ title, dueDate, notes });
    setErrors(found);
    if (found.title || found.dueDate) {
      document.getElementById(found.title ? TITLE_ID : DATE_ID)?.focus();
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      await onAdd(values);
    } catch {
      setSaving(false);
      setSaveError("We couldn't add your task. Please try again.");
      return;
    }
    onClose();
  }

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-task-heading"
        aria-describedby="add-task-privacy"
        onKeyDown={handleKeyDown}
      >
        <h2 id="add-task-heading" className="dialog__title">
          Add a task
        </h2>
        <p id="add-task-privacy" className="dialog__lead">
          Only you can see tasks you add.
        </p>

        <form className="dialog__form" noValidate onSubmit={handleSubmit}>
          {saveError && (
            <p className="alert alert--error" role="alert">
              {saveError}
            </p>
          )}
          <TextField
            id={TITLE_ID}
            label="Title"
            autoComplete="off"
            value={title}
            error={errors.title}
            onChange={changeTitle}
          />
          <DateField
            id={DATE_ID}
            label="Due date (optional)"
            value={dueDate}
            error={errors.dueDate}
            selected={parseDisplayDate(dueDate) ?? ''}
            today={today}
            isSelectable={() => true}
            onChange={changeDueDate}
            onBlur={checkDueDate}
            onPick={(iso) => changeDueDate(formatDisplayDate(iso))}
          />
          <div className="field">
            <label className="field__label" htmlFor="add-task-notes">
              Notes (optional)
            </label>
            <textarea
              id="add-task-notes"
              className="field__input dialog__notes"
              rows={4}
              maxLength={NOTES_MAX_LENGTH}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div className="dialog__actions">
            <button
              type="button"
              className="button button--secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="button button--primary" disabled={saving}>
              {saving ? 'Adding…' : 'Add task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
