import { ApiError } from './ApiError';
import { currentSessionEmail } from './mockAuthApi';
import { currentSchoolId } from './mockOnboardingApi';
import { MOCK_PLACES } from './mockPlaces';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { todayInHalifax } from '../utils/dates';
import { readStorage, writeStorage } from '../utils/storage';
import { containsSin, MAX_QUESTION_LENGTH, SIN_REFUSAL } from '../validation/askQuestion';
import { TOO_MANY_REQUESTS, UNAUTHORIZED, UNPROCESSABLE } from './statusCodes';
import { latency } from './mockLatency';

export { MAX_QUESTION_LENGTH };

/*
 * In-browser stand-in for the assistant endpoints (#57) in mock mode; with the backend the
 * conversation is kept in the database (#170, httpAssistantApi.js). It mirrors that contract and
 * the backend's canned answers to the four starter questions (app/services/assistant.py); the
 * text is a placeholder like the rest of the mock content (Q13). Conversations are kept per
 * signed-in student in this browser.
 */

const ASSISTANT_KEY = 'hfx.mock.assistant';
// An answer takes a moment longer than other calls, as the model would.
const THINKING_MS = 900;
const LATENCY_MS = latency(THINKING_MS);

// #52 (task #115): questions per student per Halifax day, the backend's default
// (ASSISTANT_DAILY_LIMIT). Refused questions (422) don't count; New conversation doesn't reset it.
export const DAILY_QUESTION_LIMIT = 30;

// #189: the backend's general fallback. With a finished profile the backend names the
// student's own office (and logs the question for admins); the mock keeps the general one.
export const FALLBACK_ANSWER =
  "I don't have verified information on that. Your school's international student office can help.";

// #188: the backend's fixed reply to immigration, tax or legal advice
// (backend/app/services/guardrails/advice.py, which this check copies in short).
export const ADVICE_ANSWER =
  "I can't give immigration, tax or legal advice. For advice about your situation, contact your " +
  "school's international office, or the Government of Canada (IRCC for immigration, the CRA for " +
  "taxes).";

// A subject and a judgement about the student's own case, both needed (see advice.py).
const ADVICE_TOPIC_WORDS = [
  'pr',
  'permanent resid[a-z]*',
  'immigra[a-z]*',
  'visas?',
  'permits?',
  'pgwp',
  'citizenship',
  'deport[a-z]*',
  'refugee',
  'asylum',
  'ircc',
  'tax(es|ed)?',
  'cra',
  'legal[a-z]*',
  'illegal[a-z]*',
  'laws?',
  'lawyers?',
  'lawsuit',
  'sue',
  'court',
  'lease',
  'landlord',
  'evict[a-z]*',
];
const ADVICE_JUDGEMENT_WORDS = [
  'should (i|we)',
  'allowed',
  'eligib[a-z]*',
  'qualify',
  'is it legal',
  'appeal[a-z]*',
  'refus[a-z]*',
  'reject[a-z]*',
  'denied',
  'chances?',
  'advice',
  'advise',
  'recommend[a-z]*',
  'lawyers?',
];
const anyWord = (words) => new RegExp(`\\b(${words.join('|')})\\b`, 'i');
const ADVICE_TOPIC = anyWord(ADVICE_TOPIC_WORDS);
const ADVICE_JUDGEMENT = anyWord(ADVICE_JUDGEMENT_WORDS);

function asksForAdvice(question) {
  return ADVICE_TOPIC.test(question) && ADVICE_JUDGEMENT.test(question);
}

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
    text:
      'Bring your original passport and your study permit or work permit; copies are not ' +
      'accepted. Apply in person at a Service Canada Centre and you usually get your SIN the ' +
      'same day.',
    tasks: ['sin'],
    places: ['service-canada-halifax'],
  },
  'how do i activate my gic?': {
    text:
      'Once you are in Canada, visit the bank that holds your GIC with your passport, study ' +
      'permit and GIC certificate. The bank opens your account and pays out the first part of ' +
      'the money.',
    tasks: ['activate-gic', 'bank-account'],
    places: [],
  },
  'where is the nearest service canada?': {
    text: 'The Service Canada Centre in Halifax handles SIN applications. Check its hours for today before you go.',
    tasks: [],
    places: ['service-canada-halifax'],
  },
};

// [text, sources] for a question, like the backend: advice first, then the starter answers.
function replyTo(question) {
  if (asksForAdvice(question)) return [ADVICE_ANSWER, []];
  const canned = cannedAnswerFor(question);
  if (!canned) return [FALLBACK_ANSWER, []];
  return [canned.text, [...taskSources(canned.tasks), ...canned.places.map(placeSource)]];
}

// #191: like the backend (which answers this from the student's own tasks), the bus pass
// answer follows the school: Dal includes the U-Pass in fees.
const BUS_QUESTION = 'do i need a bus pass?';
const BUS_ANSWERS = {
  DAL: {
    text:
      'Your U-Pass is included in your student fees, so you do not need to buy a bus pass. ' +
      'Activate it to ride Halifax Transit.',
    tasks: ['u-pass'],
    places: [],
  },
  other: {
    text:
      "Your school's transit pass lets you ride Halifax Transit buses and ferries. The task on " +
      "your checklist explains how to get it.",
    tasks: ['u-pass'],
    places: [],
  },
};

function cannedAnswerFor(question) {
  const key = normalise(question);
  if (key !== BUS_QUESTION) return CANNED_ANSWERS[key];
  return BUS_ANSWERS[currentSchoolId()] ?? BUS_ANSWERS.other;
}

function normalise(question) {
  return question.trim().replace(/\s+/g, ' ').toLowerCase();
}

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function signedInEmail() {
  const email = currentSessionEmail();
  if (!email) throw new ApiError(UNAUTHORIZED, 'Not signed in');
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

function questionProblem(trimmed) {
  if (!trimmed || trimmed.length > MAX_QUESTION_LENGTH) {
    return `Enter a question of up to ${MAX_QUESTION_LENGTH} characters`;
  }
  // Like the backend: a question holding a SIN is refused and never stored.
  return containsSin(trimmed) ? SIN_REFUSAL : undefined;
}

// Questions asked today (Halifax time); the count starts again each day.
const askedOn = (state, today) => (state.usage?.day === today ? state.usage.count : 0);

export async function askQuestion(text) {
  await simulateLatency();
  const email = signedInEmail();
  const trimmed = text.trim();
  const problem = questionProblem(trimmed);
  if (problem) throw new ApiError(UNPROCESSABLE, problem);

  const state = loadState(email);
  const today = todayInHalifax();
  const askedToday = askedOn(state, today);
  // The page doesn't use Retry-After (it only says "come back tomorrow"), so the mock leaves it 0.
  if (askedToday >= DAILY_QUESTION_LIMIT) throw new ApiError(TOO_MANY_REQUESTS, 'Daily limit reached');

  let { nextId } = state;
  const conversationId = state.conversation.id ?? nextId++;
  const question = message(nextId++, 'student', trimmed);
  const answer = message(nextId++, 'assistant', ...replyTo(trimmed));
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
