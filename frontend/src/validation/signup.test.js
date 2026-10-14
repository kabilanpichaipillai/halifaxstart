import { describe, expect, it } from 'vitest';
import { MESSAGES, isValidPassword, normalizeEmail, validateSignUp } from './signup';

describe('normalizeEmail', () => {
  it('lowercases and trims so capitalisation cannot create duplicates', () => {
    expect(normalizeEmail('  New.Student@Dal.CA ')).toBe('new.student@dal.ca');
  });
});

describe('isValidPassword', () => {
  it.each([
    ['abcd123', false, 'under 8 characters'],
    ['abcdefgh', false, 'no number'],
    ['12345678', false, 'no letter'],
    ['abcd1234', true, '8 characters with a letter and a number'],
  ])('%s -> %s (%s)', (password, expected) => {
    expect(isValidPassword(password)).toBe(expected);
  });
});

describe('validateSignUp', () => {
  it('accepts a valid email and matching passwords', () => {
    expect(
      validateSignUp({ email: 'a@b.co', password: 'abcd1234', confirmPassword: 'abcd1234' }),
    ).toEqual({});
  });

  it('flags an invalid email, weak password and mismatched confirmation', () => {
    expect(validateSignUp({ email: 'nope', password: 'short', confirmPassword: 'other' })).toEqual({
      email: MESSAGES.emailInvalid,
      password: MESSAGES.passwordRule,
      confirmPassword: MESSAGES.confirmMismatch,
    });
  });
});
