import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeOnboarding,
  getOnboarding,
  getSchools,
  saveOnboardingAnswers,
} from './httpOnboardingApi';
import { ApiError } from './ApiError';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const NULL_ANSWERS = {
  school_id: null,
  program: null,
  arrival_date: null,
  home_country: null,
  is_international: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP onboarding API (backend contract)', () => {
  it('GETs the school list from /api/v1/schools', async () => {
    const schools = [{ id: 1, short_name: 'DAL', name: 'Dalhousie University' }];
    const fetchMock = vi.fn().mockResolvedValue(respond(200, schools));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getSchools()).resolves.toEqual(schools);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/schools', {
      method: 'GET',
      headers: undefined,
      credentials: 'include',
      body: undefined,
    });
  });

  it('maps unanswered nulls to the empty answers the screens expect', async () => {
    const state = { answers: NULL_ANSWERS, current_step: 'school', completed: false };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(200, state)));

    await expect(getOnboarding()).resolves.toEqual({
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

  it('PATCHes one screen of answers with the step to resume on', async () => {
    const state = {
      answers: { ...NULL_ANSWERS, school_id: 2 },
      current_step: 'program',
      completed: false,
    };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, state));
    vi.stubGlobal('fetch', fetchMock);

    const result = await saveOnboardingAnswers({ school_id: 2 }, 'program');

    expect(result.answers.school_id).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/onboarding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ answers: { school_id: 2 }, current_step: 'program' }),
    });
  });

  it('POSTs to /complete and returns the finished state', async () => {
    const answers = {
      school_id: 1,
      program: null,
      arrival_date: '2026-09-01',
      home_country: 'IN',
      is_international: true,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respond(200, { answers, current_step: 'international', completed: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await completeOnboarding();

    expect(result).toMatchObject({ completed: true, answers: { program: '' } });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/onboarding/complete');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('turns a 422 into an ApiError with the server message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422, { detail: 'Unknown school' })));

    const error = await saveOnboardingAnswers({ school_id: 999 }, 'program').catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, message: 'Unknown school' });
  });

  it('keeps the default message for a Pydantic validation list', async () => {
    const detail = [{ loc: ['body', 'current_step'], msg: 'bad step' }];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422, { detail })));

    const error = await saveOnboardingAnswers({}, 'nope').catch((e) => e);

    expect(error).toMatchObject({ status: 422, message: 'Request failed' });
  });

  it('reports 401 when signed out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(401, { detail: 'Not signed in' })));

    await expect(getOnboarding()).rejects.toMatchObject({ status: 401 });
  });
});
