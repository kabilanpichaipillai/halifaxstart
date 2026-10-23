import { parseDisplayDate } from '../utils/dates';

// #21: limits shared with the mock (and the backend's custom_title / notes columns).
export const TITLE_MAX_LENGTH = 255;
export const NOTES_MAX_LENGTH = 1000;

export const PERSONAL_TASK_MESSAGES = {
  titleRequired: 'Give your task a title.',
  titleTooLong: `Keep the title under ${TITLE_MAX_LENGTH} characters.`,
  dateInvalid: 'Enter a date like 24/08/2026, or leave it empty.',
};

/**
 * Checks the Add a task form (wireframe p. 22). Title is required; due date (DD/MM/YYYY) and notes
 * are optional. Returns `{ values, errors }`: values are ready to send (`due_date` ISO or null,
 * `notes` '' when empty); errors has a message per field that is wrong.
 */
export function validatePersonalTask({ title, dueDate, notes }) {
  const errors = {};
  const cleanTitle = title.trim();
  if (!cleanTitle) errors.title = PERSONAL_TASK_MESSAGES.titleRequired;
  else if (cleanTitle.length > TITLE_MAX_LENGTH) errors.title = PERSONAL_TASK_MESSAGES.titleTooLong;

  let due = null;
  if (dueDate.trim()) {
    due = parseDisplayDate(dueDate);
    if (!due) errors.dueDate = PERSONAL_TASK_MESSAGES.dateInvalid;
  }

  return {
    values: { title: cleanTitle, due_date: due, notes: notes.trim().slice(0, NOTES_MAX_LENGTH) },
    errors,
  };
}
