import { describe, expect, it } from 'vitest';
import {
  NOTES_MAX_LENGTH,
  PERSONAL_TASK_MESSAGES,
  TITLE_MAX_LENGTH,
  validatePersonalTask,
} from './personalTask';

const form = (overrides) => ({ title: '', dueDate: '', notes: '', ...overrides });

describe('validatePersonalTask (#21)', () => {
  it('needs only a title, and trims it', () => {
    expect(validatePersonalTask(form({ title: '  Buy winter boots ' }))).toEqual({
      values: { title: 'Buy winter boots', due_date: null, notes: '' },
      errors: {},
    });
  });

  it('asks for a title when it is empty or only spaces', () => {
    expect(validatePersonalTask(form({ title: '   ' })).errors).toEqual({
      title: PERSONAL_TASK_MESSAGES.titleRequired,
    });
  });

  it('refuses a title that is too long', () => {
    const { errors } = validatePersonalTask(form({ title: 'a'.repeat(TITLE_MAX_LENGTH + 1) }));
    expect(errors.title).toBe(PERSONAL_TASK_MESSAGES.titleTooLong);
    expect(validatePersonalTask(form({ title: 'a'.repeat(TITLE_MAX_LENGTH) })).errors).toEqual({});
  });

  it('turns a DD/MM/YYYY due date into an ISO date', () => {
    const { values, errors } = validatePersonalTask(form({ title: 'Boots', dueDate: '15/11/2026' }));
    expect(errors).toEqual({});
    expect(values.due_date).toBe('2026-11-15');
  });

  it('allows any real date, past ones included', () => {
    expect(validatePersonalTask(form({ title: 'A', dueDate: '01/01/2025' })).values.due_date).toBe(
      '2025-01-01',
    );
  });

  it('explains a due date that is not a real date', () => {
    for (const dueDate of ['31/02/2026', '2026-11-15', 'next week']) {
      expect(validatePersonalTask(form({ title: 'A', dueDate })).errors).toEqual({
        dueDate: PERSONAL_TASK_MESSAGES.dateInvalid,
      });
    }
  });

  it('reports every problem at once', () => {
    expect(Object.keys(validatePersonalTask(form({ dueDate: 'x' })).errors)).toEqual([
      'title',
      'dueDate',
    ]);
  });

  it('trims notes and keeps them within the limit', () => {
    expect(validatePersonalTask(form({ title: 'A', notes: '  Size 9  ' })).values.notes).toBe(
      'Size 9',
    );
    const long = validatePersonalTask(form({ title: 'A', notes: 'n'.repeat(NOTES_MAX_LENGTH + 5) }));
    expect(long.values.notes).toHaveLength(NOTES_MAX_LENGTH);
  });
});
