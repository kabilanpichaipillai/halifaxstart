import { ApiError } from './ApiError';
import { getCurrentUser } from './httpAuthApi';
import { getChecklist } from './httpChecklistApi';
import { currentSessionEmail } from './mockAuthApi';
import { MOCK_PLACES } from './mockPlaces';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';
import { USE_MOCK_API } from './mode';
import { readStorage, writeStorage } from '../utils/storage';
import { MAX_QUESTION_LENGTH } from '../validation/askQuestion';

export { MAX_QUESTION_LENGTH };

/*
 * In-browser stand-in for the assistant endpoints (#57) until the knowledge engine (F5.2/F5.3)
 * exists. It mirrors the contract in httpAssistantApi.js. It only knows canned answers to the four
 * starter questions; the text is a placeholder like the rest of the mock content (Q13).
 * Conversations are kept per signed-in student in this browser.
 *
 * It is used with the real backend too (see ./index.js). Then the student comes from
 * GET /auth/me, and task chips point at the task's id on the student's real checklist: the
 * checklist API has no slugs, so tasks are found by their seeded title (SEED_TASK_TITLES). A task
 * that isn't on the checklist gets no chip, so a chip never opens the wrong task.
 */

const ASSISTANT_KEY = 'hfx.mock.assistant';
const LATENCY_MS = import.meta.env.MODE === 'test' ? 0 : 900;

export const FALLBACK_ANSWER =
  "I don't have verified information about that yet. Try asking about one of your checklist tasks, or contact your school's international office.";

// Titles in backend/app/seed/data/tasks.json for the slugs the canned answers cite.
const SEED_TASK_TITLES = {
  sin: 'Apply for a Social Insurance Number (SIN)',
  'activate-gic': 'Activate your GIC',
  'bank-account': 'Open a bank account',
  'bus-pass': 'Get your student bus pass',
  'dal-upass': 'Activate your Dal U-Pass',
};

function placeSource(id) {
  return { type: 'place', id, label: MOCK_PLACES[id].name };
}

// Keyed by the normalised question (see normalise()). tasks: slugs it may cite, in order; only
// the ones the task library (mock) or the student's checklist (backend) has become chips.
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
    text: 'Most Halifax schools include a U-Pass in your student fees, so you usually do not need to buy a bus pass. The U-Pass task explains how to pick yours up.',
    tasks: ['bus-pass', 'dal-upass', 'u-pass'],
    places: [],
  },
  'where is the nearest service canada?': {
    text: 'The Service Canada Centre in Halifax handles SIN applications. Check its hours for today before you go.',
    tasks: [],
    places: ['service-canada-halifax'],
  },
};

function mockTaskSources(slugs) {
  return slugs
    .map((slug) => MOCK_TASK_LIBRARY.find((task) => task.slug === slug))
    .filter(Boolean)
    .map((task) => ({ type: 'task', id: task.id, label: task.title }));
}

async function backendTaskSources(slugs) {
  let tasks;
  try {
    // Personal tasks are private and never a source, even with a matching title.
    tasks = (await getChecklist()).tasks.filter((task) => !task.is_personal);
  } catch {
    return []; // e.g. 409 before onboarding is finished: answer without task chips.
  }
  return slugs
    .map((slug) => tasks.find((task) => task.title === SEED_TASK_TITLES[slug]))
    .filter(Boolean)
    .map((task) => ({ type: 'task', id: task.id, label: task.title }));
}

async function sourcesFor(canned) {
  const tasks = USE_MOCK_API
    ? mockTaskSources(canned.tasks)
    : await backendTaskSources(canned.tasks);
  return [...tasks, ...canned.places.map(placeSource)];
}

function normalise(question) {
  return question.trim().replace(/\s+/g, ' ').toLowerCase();
}

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

// Whose conversation to use; the backend's /auth/me answers 401 when nobody is signed in.
async function signedInEmail() {
  if (!USE_MOCK_API) return (await getCurrentUser()).email;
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

// One student's state: the current conversation and the next free id for messages/conversations.
function loadState(email) {
  return readAll()[email] ?? { conversation: { id: 1, messages: [] }, nextId: 2 };
}

function saveState(email, state) {
  writeStorage(localStorage, ASSISTANT_KEY, JSON.stringify({ ...readAll(), [email]: state }));
}

function message(id, role, text, sources = []) {
  return { id, role, text, sources, created_at: new Date().toISOString() };
}

export async function getConversation() {
  await simulateLatency();
  return loadState(await signedInEmail()).conversation;
}

export async function askQuestion(text) {
  await simulateLatency();
  const email = await signedInEmail();
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_QUESTION_LENGTH) {
    throw new ApiError(422, `Enter a question of up to ${MAX_QUESTION_LENGTH} characters`);
  }
  const state = loadState(email);
  const canned = CANNED_ANSWERS[normalise(trimmed)];
  const question = message(state.nextId, 'student', trimmed);
  const answer = canned
    ? message(state.nextId + 1, 'assistant', canned.text, await sourcesFor(canned))
    : message(state.nextId + 1, 'assistant', FALLBACK_ANSWER);
  const conversation = {
    ...state.conversation,
    messages: [...state.conversation.messages, question, answer],
  };
  saveState(email, { conversation, nextId: state.nextId + 2 });
  return { question, answer };
}

// The real backend keeps old conversations; this stand-in only needs the current one.
export async function startNewConversation() {
  await simulateLatency();
  const email = await signedInEmail();
  const state = loadState(email);
  const conversation = { id: state.nextId, messages: [] };
  saveState(email, { conversation, nextId: state.nextId + 1 });
  return conversation;
}
