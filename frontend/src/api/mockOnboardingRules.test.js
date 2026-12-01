import { beforeEach, describe, expect, it } from 'vitest';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from './mockAuthApi';
import { saveOnboardingAnswers } from './mockOnboardingApi';

// #180: which answers the mock onboarding API accepts, pinned before isValidAnswer's switch becomes a table.
const status = (promise) => promise.then(() => 'saved', (error) => error.status);

beforeEach(() => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false }));

describe('mock onboarding answers', () => {
  it.each([
    ['a seeded school', { school_id: 'DAL' }, 'saved'],
    ['an unknown school', { school_id: 'XYZ' }, 422],
    ['no program', { program: null }, 'saved'],
    ['a program', { program: 'MBA' }, 'saved'],
    ['a program of 255', { program: 'x'.repeat(255) }, 'saved'],
    ['a program over 255', { program: 'x'.repeat(256) }, 422],
    ['a program that is not text', { program: 5 }, 422],
    ['an ISO arrival date', { arrival_date: '2026-09-01' }, 'saved'],
    ['an arrival date in another format', { arrival_date: '01/09/2026' }, 422],
    ['a known country', { home_country: 'IN' }, 'saved'],
    ['an unknown country', { home_country: 'ZZ' }, 422],
    ['international true', { is_international: true }, 'saved'],
    ['international as text', { is_international: 'yes' }, 422],
    ['an unknown question', { favourite_colour: 'blue' }, 422],
  ])('%s', async (_, answers, expected) => {
    expect(await status(saveOnboardingAnswers(answers, 'program'))).toBe(expected);
  });
});
