import { ApiError } from './ApiError';
import { EMPTY_ANSWERS } from '../onboarding/steps';

/*
 * Contract expected from the FastAPI backend (#13, #132). All but /schools need the auth cookie.
 *   GET   /api/v1/schools              -> 200 [{id, short_name, name}]  (public; ids are integers)
 *   GET   /api/v1/onboarding           -> 200 {answers, current_step, completed}; 401 signed out
 *   PATCH /api/v1/onboarding           {answers: {...one screen's fields}, current_step} -> 200 state
 *         422 for an unknown school/country, an arrival date more than a year from today, or a
 *         required answer sent as null; `program: null` clears the program
 *   POST  /api/v1/onboarding/complete  -> 200 {..., completed: true}; 422 while an answer is missing
 *   answers = {school_id, program, arrival_date (YYYY-MM-DD), home_country (ISO alpha-2),
 *              is_international}, each null until answered.
 */

// #129: dev-only trace of each call so the request/response flow is visible in the console.
const TRACE = import.meta.env.DEV && import.meta.env.MODE !== 'test';

function trace(...args) {
  if (TRACE) console.debug('[onboardingApi]', ...args);
}

function requestInit(method, body) {
  const json = body !== undefined;
  return {
    method,
    headers: json ? { 'Content-Type': 'application/json' } : undefined,
    credentials: 'include',
    body: json ? JSON.stringify(body) : undefined,
  };
}

// Our own 422s have a string detail; Pydantic's are a list, so they fall back to the default.
const detailMessage = (data) => (typeof data?.detail === 'string' ? data.detail : undefined);

// Unlike the other clients (src/api/request.js), this one traces every call and answer.
async function request(method, path, body) {
  trace(`→ ${method} /api/v1${path}`, body ?? '');
  const response = await fetch(`/api/v1${path}`, requestInit(method, body));

  const data = await response.json().catch(() => null);
  trace(`← ${response.status} ${method} /api/v1${path}`, data);
  if (response.ok) return data;
  throw new ApiError(response.status, detailMessage(data));
}

/** The API sends null for unanswered fields; the screens expect EMPTY_ANSWERS ('' for text). */
function toUiState(state) {
  const answers = { ...EMPTY_ANSWERS };
  for (const [field, value] of Object.entries(state.answers)) {
    if (value !== null) answers[field] = value;
  }
  return { ...state, answers };
}

export function getSchools() {
  return request('GET', '/schools');
}

/** `{ answers, current_step, completed }` for the signed-in student. */
export async function getOnboarding() {
  return toUiState(await request('GET', '/onboarding'));
}

/** Saves the answers from one screen and the screen to resume on. */
export async function saveOnboardingAnswers(answers, currentStep) {
  const body = { answers, current_step: currentStep };
  return toUiState(await request('PATCH', '/onboarding', body));
}

export async function completeOnboarding() {
  return toUiState(await request('POST', '/onboarding/complete'));
}
