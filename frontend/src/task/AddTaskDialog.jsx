import { useEffect, useRef, useState } from 'react';
import DateField from '../components/DateField';
import TextField from '../components/TextField';
import { keepTabInside, lockPageScroll } from '../components/dialogFocus';
import { formatDisplayDate, parseDisplayDate, todayInHalifax } from '../utils/dates';
import { NOTES_MAX_LENGTH, validatePersonalTask } from '../validation/personalTask';

const TITLE_ID = 'add-task-title';
const DATE_ID = 'add-task-due-date';

const COPY = {
  add: {
    heading: 'Add a task',
    submit: 'Add task',
    saving: 'Adding…',
    error: "We couldn't add your task. Please try again.",
  },
  edit: {
    heading: 'Edit task',
    submit: 'Save changes',
    saving: 'Saving…',
    error: "We couldn't save your changes. Please try again.",
  },
};

// What the fields start with: empty to add a task, the task's own values to edit one.
function initialFields(task) {
  if (!task) return { title: '', dueDate: '', notes: '' };
  return {
    title: task.title ?? '',
    dueDate: task.due_date ? formatDisplayDate(task.due_date) : '',
    notes: task.notes ?? '',
  };
}

// The form's three fields and their errors.
function useTaskFields(task) {
  const [start] = useState(() => initialFields(task));
  const [title, setTitle] = useState(start.title);
  const [dueDate, setDueDate] = useState(start.dueDate);
  const [notes, setNotes] = useState(start.notes);
  const [errors, setErrors] = useState({});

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

  return { title, dueDate, notes, setNotes, errors, setErrors, changeTitle, changeDueDate, checkDueDate };
}

function TaskFields({ fields, today }) {
  return (
    <>
      <TextField
        id={TITLE_ID}
        label="Title"
        autoComplete="off"
        value={fields.title}
        error={fields.errors.title}
        onChange={fields.changeTitle}
      />
      <DateField
        id={DATE_ID}
        label="Due date (optional)"
        value={fields.dueDate}
        error={fields.errors.dueDate}
        selected={parseDisplayDate(fields.dueDate) ?? ''}
        today={today}
        isSelectable={() => true}
        onChange={fields.changeDueDate}
        onBlur={fields.checkDueDate}
        onPick={(iso) => fields.changeDueDate(formatDisplayDate(iso))}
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
          value={fields.notes}
          onChange={(event) => fields.setNotes(event.target.value)}
        />
      </div>
    </>
  );
}

function DialogActions({ copy, saving, onClose }) {
  return (
    <div className="dialog__actions">
      <button type="button" className="button button--secondary" onClick={onClose} disabled={saving}>
        Cancel
      </button>
      <button type="submit" className="button button--primary" disabled={saving}>
        {saving ? copy.saving : copy.submit}
      </button>
    </div>
  );
}

/**
 * #21 Add a task (wireframe p. 22): opens on top of the checklist. Title is required; due date
 * (same calendar as onboarding) and notes are optional. `onSave(values)` saves the task and may
 * throw; the form then stays open with what was typed. Given a `task` ({title, due_date, notes}),
 * it's the Edit form from the personal task page (p. 26), filled in.
 */
export default function AddTaskDialog({ task = null, onSave, onClose }) {
  const copy = task ? COPY.edit : COPY.add;
  const [today] = useState(todayInHalifax);
  const fields = useTaskFields(task);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    document.getElementById(TITLE_ID)?.focus();
    // The page behind shouldn't scroll while the form is open.
    return lockPageScroll();
  }, []);

  function handleKeyDown(event) {
    // The date field uses Escape first to close its calendar.
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      if (!saving) onClose();
      return;
    }
    keepTabInside(event, dialogRef.current);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const { values, errors: found } = validatePersonalTask({
      title: fields.title,
      dueDate: fields.dueDate,
      notes: fields.notes,
    });
    fields.setErrors(found);
    if (found.title || found.dueDate) {
      document.getElementById(found.title ? TITLE_ID : DATE_ID)?.focus();
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      await onSave(values);
    } catch {
      setSaving(false);
      setSaveError(copy.error);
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
          {copy.heading}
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
          <TaskFields fields={fields} today={today} />
          <DialogActions copy={copy} saving={saving} onClose={onClose} />
        </form>
      </div>
    </div>
  );
}
