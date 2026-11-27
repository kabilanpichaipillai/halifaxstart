import { describe, expect, it } from 'vitest';
import { reportAge } from './reports';

const NOW = new Date('2026-11-27T15:00:00Z');

describe('reportAge (#112)', () => {
  it.each([
    ['2026-11-27T14:59:00Z', 'Today'],
    ['2026-11-26T15:00:01Z', 'Today'],
    ['2026-11-26T15:00:00Z', '1 day ago'],
    ['2026-11-20T09:00:00Z', '7 days ago'],
  ])('a report made at %s is %s', (createdAt, label) => {
    expect(reportAge(createdAt, NOW)).toBe(label);
  });

  it('reads a backend time without a zone as UTC', () => {
    // MariaDB DATETIME has no zone; the backend stores UTC (CLAUDE.md §9).
    expect(reportAge('2026-11-25T15:00:00', NOW)).toBe('2 days ago');
  });
});
