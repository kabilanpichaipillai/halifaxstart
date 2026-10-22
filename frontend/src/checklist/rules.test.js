import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  deadlineState,
  effectiveGroup,
  formatDue,
  formatMinutes,
  groupTasks,
  progress,
  sortTasks,
} from './rules';

// Wireframe p. 21 example: looking at the app on 3 September.
const TODAY = '2026-09-03';

function task(overrides) {
  return {
    id: 1,
    title: 'Task',
    priority_group: 'do_soon',
    due_date: null,
    status: 'not_started',
    is_personal: false,
    ...overrides,
  };
}

describe('dates', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-08-24', 7)).toBe('2026-08-31');
    expect(addDays('2026-08-24', 12)).toBe('2026-09-05');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts whole days between two dates', () => {
    expect(daysBetween(TODAY, '2026-09-08')).toBe(5);
    expect(daysBetween(TODAY, TODAY)).toBe(0);
    expect(daysBetween(TODAY, '2026-08-31')).toBe(-3);
  });
});

describe('effectiveGroup (#17: due within 7 days or overdue → Do now)', () => {
  it('moves a Do soon task due in 5 days into Do now', () => {
    expect(effectiveGroup(task({ due_date: '2026-09-08' }), TODAY)).toBe('do_now');
  });

  it('moves tasks due today, in exactly 7 days, or overdue into Do now', () => {
    expect(effectiveGroup(task({ due_date: TODAY }), TODAY)).toBe('do_now');
    expect(effectiveGroup(task({ due_date: '2026-09-10' }), TODAY)).toBe('do_now');
    expect(effectiveGroup(task({ priority_group: 'later', due_date: '2026-08-01' }), TODAY)).toBe(
      'do_now',
    );
  });

  it('keeps the usual group when due in 8 days or more, or with no deadline', () => {
    expect(effectiveGroup(task({ due_date: '2026-09-11' }), TODAY)).toBe('do_soon');
    expect(effectiveGroup(task({ priority_group: 'explore' }), TODAY)).toBe('explore');
  });

  it('does not promote finished tasks (Done or Applied)', () => {
    expect(effectiveGroup(task({ due_date: '2026-09-05', status: 'done' }), TODAY)).toBe('do_soon');
    expect(effectiveGroup(task({ due_date: '2026-08-31', status: 'applied' }), TODAY)).toBe(
      'do_soon',
    );
  });
});

describe('deadlineState and formatDue (#22)', () => {
  it('says overdue in words: "Was due 31 Aug"', () => {
    const late = task({ due_date: '2026-08-31' });
    expect(deadlineState(late, TODAY)).toBe('overdue');
    expect(formatDue(late, TODAY)).toBe('Was due 31 Aug');
  });

  it('warns within 3 days with the number of days', () => {
    expect(formatDue(task({ due_date: TODAY }), TODAY)).toBe('Due today · 3 Sep');
    expect(formatDue(task({ due_date: '2026-09-04' }), TODAY)).toBe('Due tomorrow · 4 Sep');
    const soon = task({ due_date: '2026-09-05' });
    expect(deadlineState(soon, TODAY)).toBe('warning');
    expect(formatDue(soon, TODAY)).toBe('Due in 2 days · 5 Sep');
  });

  it('shows a plain date further out, with the year when it is not this year', () => {
    const later = task({ due_date: '2026-09-07' });
    expect(deadlineState(later, TODAY)).toBe('ok');
    expect(formatDue(later, TODAY)).toBe('Due 7 Sep');
    expect(formatDue(task({ due_date: '2027-04-30' }), TODAY)).toBe('Due 30 Apr 2027');
  });

  it('says "No deadline" when there is none', () => {
    expect(deadlineState(task({}), TODAY)).toBe('none');
    expect(formatDue(task({}), TODAY)).toBe('No deadline');
  });

  it('never marks a finished task as late', () => {
    const done = task({ due_date: '2026-08-31', status: 'done' });
    expect(deadlineState(done, TODAY)).toBe('ok');
    expect(formatDue(done, TODAY)).toBe('Due 31 Aug');
  });
});

describe('formatMinutes', () => {
  it('shows minutes and hours', () => {
    expect(formatMinutes(30)).toBe('30 min');
    expect(formatMinutes(60)).toBe('1 h');
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(null)).toBe('');
  });
});

describe('sortTasks', () => {
  it('orders by due date, undated after, and drops Done tasks to the bottom', () => {
    const tasks = [
      task({ id: 1, due_date: null }),
      task({ id: 2, due_date: '2026-09-20', status: 'done' }),
      task({ id: 3, due_date: '2026-09-14' }),
      task({ id: 4, due_date: '2026-09-01' }),
      task({ id: 5, due_date: null }),
    ];
    expect(sortTasks(tasks).map((t) => t.id)).toEqual([4, 3, 1, 5, 2]);
  });
});

describe('groupTasks and progress', () => {
  const tasks = [
    task({ id: 1, priority_group: 'do_now', due_date: '2026-08-31' }),
    task({ id: 2, priority_group: 'do_soon', due_date: '2026-09-08' }),
    task({ id: 3, priority_group: 'do_soon', due_date: '2026-09-24', status: 'done' }),
    task({ id: 4, priority_group: 'later', is_personal: true, status: 'done' }),
  ];

  it('returns the four groups in order with their tasks', () => {
    const groups = groupTasks(tasks, TODAY);
    expect(groups.map((g) => g.label)).toEqual(['Do now', 'Do soon', 'Explore', 'Later']);
    expect(groups.map((g) => g.tasks.map((t) => t.id))).toEqual([[1, 2], [3], [], [4]]);
    expect(groups[2].empty).toBe('Nothing to explore right now.');
  });

  it('leaves out Done tasks when hiding completed, and counts what it hid', () => {
    const groups = groupTasks(tasks, TODAY, { hideCompleted: true });
    expect(groups.map((g) => g.tasks.length)).toEqual([2, 0, 0, 0]);
    expect(groups.map((g) => g.hiddenCount)).toEqual([0, 1, 0, 1]);
  });

  it('counts every task towards progress, personal ones included', () => {
    expect(progress(tasks)).toEqual({ done: 2, total: 4 });
    expect(progress([])).toEqual({ done: 0, total: 0 });
  });
});
