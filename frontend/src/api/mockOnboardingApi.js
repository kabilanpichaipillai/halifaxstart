import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { EMPTY_ANSWERS, STEPS, firstUnansweredIndex, stepIndex } from '../onboarding/steps';
import COUNTRIES from '../data/countries.json';
import { UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { latency } from './mockLatency';

// As in the backend (student_profiles.program).
const MAX_PROGRAM_LENGTH = 255;

/*
 * In-browser stand-in for the onboarding endpoints (#13) in mock mode; httpOnboardingApi.js has
 * the real contract. Answers are kept per signed-in student, so leaving midway and logging in
 * again in the same browser resumes where they left off (the backend does it across devices).
 */

// The mock's school list; the backend serves the seeded schools table instead.
export const SEEDED_SCHOOLS = [
  { id: 'DAL', short_name: 'DAL', name: 'Dalhousie University' },
  { id: 'SMU', short_name: 'SMU', name: "Saint Mary's University" },
  { id: 'MSVU', short_name: 'MSVU', name: 'Mount Saint Vincent University' },
  { id: 'NSCC', short_name: 'NSCC', name: 'NSCC' },
  { id: 'OTHER', short_name: 'OTHER', name: 'Other' },
];

const ONBOARDING_KEY = 'hfx.mock.onboarding';
const LATENCY_MS = latency();
const COUNTRY_CODES = new Set(COUNTRIES.map((country) => country.code));

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, ONBOARDING_KEY)) ?? {};
  } catch {
    return {};
  }
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
  return email;
}

function emptyState() {
  return { answers: { ...EMPTY_ANSWERS }, current_step: STEPS[0].slug, completed: false };
}

function loadState(email) {
  return { ...emptyState(), ...readAll()[email] };
}

function saveState(email, state) {
  writeStorage(localStorage, ONBOARDING_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

// One check per onboarding question; a question not listed here is never accepted.
const ANSWER_CHECKS = {
  school_id: (value) => SEEDED_SCHOOLS.some((school) => school.id === value),
  program: (value) => value === null || (typeof value === 'string' && value.length <= MAX_PROGRAM_LENGTH),
  arrival_date: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
  home_country: (value) => COUNTRY_CODES.has(value),
  is_international: (value) => typeof value === 'boolean',
};

function isValidAnswer(field, value) {
  const check = Object.hasOwn(ANSWER_CHECKS, field) ? ANSWER_CHECKS[field] : null;
  return check ? check(value) : false;
}

export async function getSchools() {
  await simulateLatency();
  return SEEDED_SCHOOLS;
}

/** The signed-in student's school answer ('DAL', ...), or '' (#191: the mock bus answer). */
export function currentSchoolId() {
  const email = currentSessionEmail();
  return email ? loadState(email).answers.school_id : '';
}

/** `{ answers, current_step, completed }` for the signed-in student. */
export async function getOnboarding() {
  await simulateLatency();
  return loadState(signedInEmail());
}

/**
 * Saves the answers from one screen and the screen to resume on. `program: null` clears the
 * program (Skip).
 */
export async function saveOnboardingAnswers(answers, currentStep) {
  await simulateLatency();
  const email = signedInEmail();
  const invalid = Object.entries(answers).some(([field, value]) => !isValidAnswer(field, value));
  if (invalid || stepIndex(currentStep) === -1) throw new ApiError(UNPROCESSABLE, 'Invalid answer');

  const state = loadState(email);
  const cleaned = 'program' in answers ? { ...answers, program: answers.program ?? '' } : answers;
  const next = { ...state, answers: { ...state.answers, ...cleaned }, current_step: currentStep };
  saveState(email, next);
  return next;
}

export async function completeOnboarding() {
  await simulateLatency();
  const email = signedInEmail();
  const state = loadState(email);
  if (firstUnansweredIndex(state.answers) < STEPS.length) {
    throw new ApiError(UNPROCESSABLE, 'Some questions are not answered');
  }
  const next = { ...state, completed: true };
  saveState(email, next);
  return next;
}

/** Test helper: forget everyone's onboarding answers. */
export function resetMockOnboarding() {
  removeStorage(localStorage, ONBOARDING_KEY);
}
