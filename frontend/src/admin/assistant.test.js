import { describe, expect, it } from 'vitest';
import { formatCost, formatLastAsked, parseLimit, studentTypeLabel } from './assistant';

// #52b (A7): helpers for the admin Assistant page.
describe('parseLimit', () => {
  it.each([
    ['20', 20],
    [' 20 ', 20],
    ['1', 1],
    ['1000', 1000],
  ])('accepts %j', (text, value) => {
    expect(parseLimit(text)).toBe(value);
  });

  it.each(['', '  ', '0', '1001', '2.5', '-3', 'abc', '12 questions'])('refuses %j', (text) => {
    expect(parseLimit(text)).toBeNull();
  });
});

describe('formatCost', () => {
  it('shows dollars and cents', () => {
    expect(formatCost(0.05)).toBe('$0.05');
    expect(formatCost(0)).toBe('$0.00');
    expect(formatCost(12.5)).toBe('$12.50');
  });
});

describe('studentTypeLabel', () => {
  it('uses plain words', () => {
    expect(studentTypeLabel('international')).toBe('International');
    expect(studentTypeLabel('domestic')).toBe('Domestic');
    expect(studentTypeLabel('unknown')).toBe('Not set yet');
  });
});

describe('formatLastAsked', () => {
  it('reads a stored UTC time and shows it as a Halifax date', () => {
    expect(formatLastAsked('2026-11-27T15:30:00')).toContain('Nov 27, 2026');
  });

  it('uses the Halifax day, not the UTC day', () => {
    // 01:00 UTC on 28 Nov is still the evening of 27 Nov in Halifax.
    expect(formatLastAsked('2026-11-28T01:00:00')).toContain('Nov 27, 2026');
  });
});
