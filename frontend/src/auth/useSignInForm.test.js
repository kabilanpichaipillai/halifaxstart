import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../validation/signup';
import { signInErrorMessage } from './useSignInForm';

// #5/#158, shared by both sign-in pages since #179.
describe('signInErrorMessage', () => {
  it.each([
    [{ status: 401 }, MESSAGES.invalidCredentials],
    [{ status: 422 }, MESSAGES.invalidCredentials],
    [{ status: 429 }, MESSAGES.tooManyAttempts],
    [{ status: 500 }, 'Something went wrong. Please try again.'],
    [new TypeError('Failed to fetch'), 'Something went wrong. Please try again.'],
    [undefined, 'Something went wrong. Please try again.'],
  ])('%o -> %s', (error, message) => {
    expect(signInErrorMessage(error)).toBe(message);
  });
});
