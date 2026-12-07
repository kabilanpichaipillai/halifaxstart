import { describe, expect, it } from 'vitest';
import { matchesAudience, matchesChoice, matchesStatus, matchesText } from './filters';

// #180: the checks the admin Tasks and Emergency lists combine.
describe('admin list filters', () => {
  it.each([
    ['', ['Bank'], true],
    ['bank', ['Open a Bank account', 'open-a-bank-account'], true],
    ['bank-account', ['Open a bank account', 'open-a-bank-account'], true],
    ['msi', ['Open a bank account', 'open-a-bank-account'], false],
  ])('matchesText(%j) in %j is %s', (search, fields, expected) => {
    expect(matchesText(search, ...fields)).toBe(expected);
  });

  it.each([
    ['', 'health', true],
    ['health', 'health', true],
    ['health', 'police', false],
  ])('matchesChoice(%j, %j) is %s', (picked, value, expected) => {
    expect(matchesChoice(picked, value)).toBe(expected);
  });

  it.each([
    ['all', true, true],
    ['all', false, true],
    ['active', true, true],
    ['active', false, false],
    ['inactive', false, true],
    ['inactive', true, false],
  ])('matchesStatus(%j) for is_active %s is %s', (status, isActive, expected) => {
    expect(matchesStatus({ is_active: isActive }, status)).toBe(expected);
  });

  it.each([
    ['', null, true],
    ['', 1, true],
    ['everyone', null, true],
    ['everyone', 1, false],
    ['1', 1, true],
    ['1', 2, false],
    ['1', null, false],
  ])('matchesAudience(%j) for school %s is %s', (audience, schoolId, expected) => {
    expect(matchesAudience({ school_id: schoolId }, audience)).toBe(expected);
  });
});
