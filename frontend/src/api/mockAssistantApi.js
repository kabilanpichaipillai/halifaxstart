import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { MOCK_PLACES } from './mockPlaces';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { todayInHalifax } from '../utils/dates';
import { readStorage, writeStorage } from '../utils/storage';
import { containsSin, MAX_QUESTION_LENGTH, SIN_REFUSAL } from '../validation/askQuestion';

export { MAX_QUESTION_LENGTH };

/*
 * In-browser stand-in for the assistant endpoints (#57) in mock mode; with the backend the
 * conversation is kept in the database (#170, httpAssistantApi.js). It mirrors that contract and
 * the backend's canned answers to the four starter questions (app/services/assistant.py); the
 * text is a placeholder like the rest of the mock content (Q13). Conversations are kept per
 * signed-in student in this browser.
 */

const ASSISTANT_KEY = 'hfx.mock.assistant';
const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : 900;

// #52 (task #115): questions per student per Halifax day, the backend's default
// (ASSISTANT_DAILY_LIMIT). Refused questions (422) don't count; New conversation doesn't reset it.
export const DAILY_QUESTION_LIMIT = 30;

export const FALLBACK_ANSWER =
  "I don't have verified information about that yet. Try asking about one of your checklist tasks, or contact your school's international office.";

function taskSources(slugs) {
  return slugs
    .map((slug) => MOCK_TASK_LIBRARY.find((task) => task.slug === slug))
    .filter(Boolean)
    .map((task) => ({ type: 'task', id: task.id, label: task.title }));
}

function placeSource(id) {
  return { type: 'place', id, label: MOCK_PLACES[id].name };
}

// Keyed by the normalised question (see normalise()). tasks: slugs it may cite, in order; only
// those in the mock task library become chips (the backend also checks the student's checklist).
const CANNED_ANSWERS = {
  'what do i need to bring for my sin appointment?': {
    text: 'Bring your original passport and your study permit or work permit; copies are not accepted. Apply in person at a Service Canada Centre and you usually get your SIN the same day.',
    tasks: ['sin'],
    places: ['service-canada-halifax'],
  },
  'how do i activate my gic?': {
    text: 'Once you are in Canada, visit the bank that holds your GIC with your passport, study permit and GIC certificate. The bank opens your account and pays out the first part of the money.',
    tasks: ['activate-gic', 'bank-account'],
    places: [],
  },
  'do i need a bus pass?': {
    text: 'Most Halifax schools include a U-Pass in your student fees, so you usually do not need to buy a bus pass. The task on your checklist explains how to get yours.',
    tasks: ['bus-pass', 'dal-upass', 'u-pass'],
    places: [],
  },
  'where is the nearest service canada?': {
    text: 'The Service Canada Centre in Halifax handles SIN applications. Check its hours for today before you go.',
    tasks: [],
    places: ['service-canada-halifax'],
  },
};

function normalise(question) {
  return question.trim().replace(/\s+/g, ' ').toLowerCase();
}

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(401, 'Not signed in');
  return email;
}

function readAll() {
  try {
    return JSON.parse(readStorage(localStorage, ASSISTANT_KEY)) ?? {};
  } catch {
    return {};
  }
}

// One student's state: the current conversation, the next free id for messages/conversations, and
// usage: {day, count}, today's questions (added by #52; older saved states don't have it).
function loadState(email) {
  return readAll()[email] ?? { conversation: { id: null, messages: [] }, nextId: 1 };
}

function saveState(email, state) {
  writeStorage(localStorage, ASSISTANT_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

function message(id, role, text, sources = []) {
  return { id, role, text, sources, created_at: new Date().toISOString() };
}

export async function getConversation() {
  await simulateLatency();
  return loadState(signedInEmail()).conversation;
}

export async function askQuestion(text) {
  await simulateLatency();
  const email = signedInEmail();
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_QUESTION_LENGTH) {
    throw new ApiError(422, `Enter a question of up to ${MAX_QUESTION_LENGTH} characters`);
  }
  // Like the backend: a question holding a SIN is refused and never stored.
  if (containsSin(trimmed)) throw new ApiError(422, SIN_REFUSAL);

  const state = loadState(email);
  const today = todayInHalifax();
  const askedToday = state.usage?.day === today ? state.usage.count : 0;
  // The page doesn't use Retry-After (it only says "come back tomorrow"), so the mock leaves it 0.
  if (askedToday >= DAILY_QUESTION_LIMIT) throw new ApiError(429, 'Daily limit reached');

  let { nextId } = state;
  const conversationId = state.conversation.id ?? nextId++;
  const canned = CANNED_ANSWERS[normalise(trimmed)];
  const question = message(nextId++, 'student', trimmed);
  const answer = canned
    ? message(nextId++, 'assistant', canned.text, [
        ...taskSources(canned.tasks),
        ...canned.places.map(placeSource),
      ])
    : message(nextId++, 'assistant', FALLBACK_ANSWER);
  const conversation = {
    id: conversationId,
    messages: [...state.conversation.messages, question, answer],
  };
  saveState(email, { conversation, nextId, usage: { day: today, count: askedToday + 1 } });
  return { question, answer };
}

// The real backend keeps old conversations; this stand-in only needs the current one.
export async function startNewConversation() {
  await simulateLatency();
  const email = signedInEmail();
  const state = loadState(email);
  const conversation = { id: state.nextId, messages: [] };
  saveState(email, { ...state, conversation, nextId: state.nextId + 1 });
  return conversation;
}
