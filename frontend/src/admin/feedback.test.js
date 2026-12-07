import { describe, expect, it } from 'vitest';
import { MIN_RESPONSES, percentHelpful, rankFeedback, formatPercent } from './feedback';

const row = (id, title, helpful, notHelpful) => ({
  task: { id, title },
  is_active: true,
  helpful,
  not_helpful: notHelpful,
  responses: helpful + notHelpful,
  percent_helpful: percentHelpful(helpful, helpful + notHelpful),
  comment_count: 0,
});

describe('feedback ranking rules (#49, same as the backend)', () => {
  it.each([
    [1, 8, 13],
    [1, 3, 33],
    [2, 3, 67],
    [0, 3, 0],
    [3, 3, 100],
  ])('%i helpful of %i is %i%% (whole number, half up)', (helpful, responses, percent) => {
    expect(percentHelpful(helpful, responses)).toBe(percent);
  });

  it('has no percent without responses', () => {
    expect(percentHelpful(0, 0)).toBeNull();
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(67)).toBe('67%');
  });

  it('ranks worst first, then more thumbs down, then title', () => {
    const { ranked } = rankFeedback([
      row(1, 'Phone', 3, 0),
      row(2, 'Bank', 0, 3),
      row(3, 'SIN', 0, 4),
      row(4, 'Taxes', 1, 2),
      row(5, 'Alpha', 0, 3),
    ]);

    expect(ranked.map((r) => r.task.title)).toEqual(['SIN', 'Alpha', 'Bank', 'Taxes', 'Phone']);
  });

  it(`needs ${MIN_RESPONSES} responses to rank; the rest wait, most responses first`, () => {
    const { ranked, not_enough_data: waiting } = rankFeedback([
      row(1, 'Three', 1, 2),
      row(2, 'Two', 1, 1),
      row(3, 'None', 0, 0),
      row(4, 'One', 1, 0),
    ]);

    expect(MIN_RESPONSES).toBe(3);
    expect(ranked.map((r) => r.task.title)).toEqual(['Three']);
    expect(waiting.map((r) => r.task.title)).toEqual(['Two', 'One', 'None']);
  });
});
