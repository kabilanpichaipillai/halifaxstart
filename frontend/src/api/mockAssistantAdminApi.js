import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { MAX_DAILY_LIMIT, MIN_DAILY_LIMIT } from '../admin/assistant';
import { ApiError } from './ApiError';
import { NOT_FOUND, UNPROCESSABLE } from './statusCodes';

/*
 * #52b (A7): in-browser stand-in for the admin Assistant endpoints (contract in
 * httpAssistantAdminApi.js), with the same rules as the backend. The data is kept in this
 * browser's storage, so changes survive a page refresh.
 */

const KEY = 'hfx.mock.assistantAdmin';
const DEFAULT_LIMIT = 30;
const ASKED_TODAY = 18;
const COST_PER_QUESTION = 0.01;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const halifaxDay = (date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Halifax' }).format(date);

const ago = (ms) => new Date(Date.now() - ms).toISOString().slice(0, 19);

function seed() {
  const rows = [
    ['How do I get a SIM card without a credit card?', 'international', 9, 1000],
    ['Can I work off campus in my first term?', 'international', 6, 2000],
    ['Where do I renew my health card?', 'domestic', 4, 3 * DAY],
    ['Is there a food bank near campus?', 'unknown', 2, 5 * DAY],
  ];
  return {
    limit: DEFAULT_LIMIT,
    rows: rows.map(([question_text, student_type, occurrence_count, age], index) => ({
      id: index + 1,
      question_text,
      student_type,
      occurrence_count,
      last_asked_at: ago(age),
      is_addressed: false,
    })),
  };
}

function load() {
  const stored = readStorage(localStorage, KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // Fall through to the starting data.
    }
  }
  return seed();
}

function save(state) {
  writeStorage(localStorage, KEY, JSON.stringify(state));
}

/** For tests and demos: back to the starting data. */
export function resetMockAssistantAdmin() {
  removeStorage(localStorage, KEY);
}

export async function getSummary() {
  const state = load();
  const today = halifaxDay(new Date());
  const unansweredToday = state.rows.filter(
    (row) => !row.is_addressed && halifaxDay(new Date(`${row.last_asked_at}Z`)) === today,
  ).length;
  return {
    today_asked: ASKED_TODAY,
    today_unanswered: unansweredToday,
    estimated_cost_cad: Math.round(ASKED_TODAY * COST_PER_QUESTION * 100) / 100,
    daily_limit: state.limit,
  };
}

export async function listUnanswered(includeAddressed = false) {
  return load()
    .rows.filter((row) => includeAddressed || !row.is_addressed)
    .sort(
      (a, b) =>
        b.occurrence_count - a.occurrence_count ||
        b.last_asked_at.localeCompare(a.last_asked_at) ||
        a.id - b.id,
    );
}

export async function setAddressed(id, isAddressed) {
  const state = load();
  const row = state.rows.find((item) => item.id === id);
  if (!row) throw new ApiError(NOT_FOUND, 'Question not found');
  row.is_addressed = Boolean(isAddressed);
  save(state);
  return { ...row };
}

export async function setDailyLimit(limit) {
  const valid = Number.isInteger(limit) && limit >= MIN_DAILY_LIMIT && limit <= MAX_DAILY_LIMIT;
  if (!valid) {
    throw new ApiError(UNPROCESSABLE, `The limit must be a whole number from ${MIN_DAILY_LIMIT} to ${MAX_DAILY_LIMIT}`);
  }
  const state = load();
  state.limit = limit;
  save(state);
  return { daily_limit: limit };
}
