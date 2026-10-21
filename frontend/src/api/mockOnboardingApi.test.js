import { describe, expect, it } from 'vitest';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from './mockAuthApi';
import {
  completeOnboarding,
  getOnboarding,
  getSchools,
  saveOnboardingAnswers,
} from './mockOnboardingApi';

const OTHER_EMAIL = 'new.student@dal.ca';

function signInSeeded() {
  return logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
}

describe('mock onboarding API', () => {
  it('lists the five seeded schools', async () => {
    const schools = await getSchools();
    expect(schools.map((school) => school.name)).toEqual([
      'Dalhousie University',
      "Saint Mary's University",
      'Mount Saint Vincent University',
      'NSCC',
      'Other',
    ]);
  });

  it('refuses when nobody is signed in', async () => {
    await expect(getOnboarding()).rejects.toMatchObject({ status: 401 });
  });

  it('starts empty on the first question', async () => {
    await signInSeeded();
    expect(await getOnboarding()).toEqual({
      answers: {
        school_id: '',
        program: '',
        arrival_date: '',
        home_country: '',
        is_international: null,
      },
      current_step: 'school',
      completed: false,
    });
  });

  it('keeps answers per student across log out and log in', async () => {
    await signInSeeded();
    await saveOnboardingAnswers({ school_id: 'SMU' }, 'program');
    await logOut();

    await signUp({ email: OTHER_EMAIL, password: 'abcd1234' });
    expect((await getOnboarding()).answers.school_id).toBe('');
    await logOut();

    await signInSeeded();
    expect(await getOnboarding()).toMatchObject({
      answers: { school_id: 'SMU' },
      current_step: 'program',
    });
  });

  it('clears the program when it is skipped', async () => {
    await signInSeeded();
    await saveOnboardingAnswers({ program: 'Bachelor of Commerce' }, 'arrival');
    const state = await saveOnboardingAnswers({ program: null }, 'arrival');
    expect(state.answers.program).toBe('');
  });

  it('rejects answers that are not on the lists', async () => {
    await signInSeeded();
    await expect(saveOnboardingAnswers({ school_id: 'XYZ' }, 'program')).rejects.toMatchObject({
      status: 422,
    });
    await expect(saveOnboardingAnswers({ home_country: 'ZZ' }, 'international')).rejects.toMatchObject(
      { status: 422 },
    );
  });

  it('completes only once every required question is answered', async () => {
    await signInSeeded();
    await expect(completeOnboarding()).rejects.toMatchObject({ status: 422 });

    await saveOnboardingAnswers(
      { school_id: 'DAL', arrival_date: '2026-08-24', home_country: 'IN', is_international: true },
      'international',
    );
    expect(await completeOnboarding()).toMatchObject({ completed: true });
  });
});
