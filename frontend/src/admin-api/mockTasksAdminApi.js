import { ApiError } from '../api/ApiError';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { listPlaces } from './mockPlacesAdminApi';
import { listSchools } from './mockSchoolsAdminApi';
import { MAX_DOCUMENTS, MAX_LINKS, PRIORITY_GROUPS } from './httpTasksAdminApi';
import { CONFLICT, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';
import { latency } from '../api/mockLatency';

// As in the backend: tasks.title is 255 characters; a made slug leaves room for a -2 suffix.
const MAX_TITLE_LENGTH = 255;
const MAX_SLUG_LENGTH = 95;

/*
 * In-browser stand-in for the admin Tasks endpoints (#121), with the same rules as the backend.
 * Tasks are kept in this browser's storage, so changes survive a page refresh.
 */

const TASKS_KEY = 'hfx.mock.adminTasks';
const LATENCY_MS = latency();
const ADMIN_EMAIL = 'admin@hfxstart.local';

function sample(fields) {
  return {
    full_description: null,
    estimated_time_minutes: null,
    is_international_only: false,
    is_application: false,
    place_id: null,
    deadline_type: 'none',
    deadline_days_offset: null,
    fixed_deadline_date: null,
    required_documents: [],
    official_links: [],
    source_url: null,
    last_verified_at: null,
    is_active: true,
    school_ids: [],
    prerequisite_ids: [],
    updated_at: '2026-11-01T12:00:00',
    updated_by_email: ADMIN_EMAIL,
    ...fields,
  };
}

const INITIAL_TASKS = [
  sample({
    id: 1,
    slug: 'apply-for-a-sin',
    title: 'Apply for a SIN',
    short_description: 'Get your Social Insurance Number so you can work in Canada',
    category: 'legal_immigration',
    priority_group: 'do_now',
    is_international_only: true,
    is_application: true,
    deadline_type: 'arrival_relative',
    deadline_days_offset: 14,
    required_documents: ['Passport', 'Study permit'],
    official_links: [
      {
        label: 'Service Canada: SIN',
        url: 'https://www.canada.ca/en/employment-social-development/services/sin.html',
      },
    ],
    last_verified_at: '2026-11-10T15:00:00',
  }),
  sample({
    id: 2,
    slug: 'open-a-bank-account',
    title: 'Open a bank account',
    short_description: 'Set up a Canadian bank account for rent and tuition',
    category: 'finance',
    priority_group: 'do_soon',
    estimated_time_minutes: 45,
    required_documents: ['Passport', 'Study permit', 'Proof of address'],
  }),
  sample({
    id: 3,
    slug: 'enrol-in-msi',
    title: 'Enrol in MSI health coverage',
    short_description: 'Apply for Nova Scotia health insurance',
    category: 'health',
    priority_group: 'do_now',
    is_international_only: true,
    is_application: true,
    deadline_type: 'fixed_date',
    fixed_deadline_date: '2027-01-31',
    last_verified_at: '2026-11-12T09:30:00',
  }),
  sample({
    id: 4,
    slug: 'get-a-transit-pass',
    title: 'Get a transit pass',
    short_description: 'Pick up your Halifax Transit pass',
    category: 'transit',
    priority_group: 'explore',
    school_ids: [1],
  }),
  sample({
    id: 5,
    slug: 'old-orientation-checklist',
    title: 'Old orientation checklist',
    short_description: 'Replaced by the new onboarding',
    category: 'settling_in',
    priority_group: 'later',
    is_active: false,
  }),
];

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function readTasks() {
  try {
    return JSON.parse(readStorage(localStorage, TASKS_KEY)) ?? INITIAL_TASKS;
  } catch {
    return INITIAL_TASKS;
  }
}

function saveTasks(tasks) {
  writeStorage(localStorage, TASKS_KEY, JSON.stringify(tasks));
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
}

function freeSlug(tasks, base) {
  if (!base) throw new ApiError(UNPROCESSABLE, 'The title needs letters or numbers to make a slug from');
  const taken = new Set(tasks.map((t) => t.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

/** #20: the loop a save would create, as "a → b → a", or null. `own` is the task being saved. */
function findLoop(tasks, own, prerequisiteIds) {
  const graph = new Map(tasks.map((t) => [t.id, t.prerequisite_ids]));
  graph.set(own.id, prerequisiteIds);
  const prerequisitesOf = (id) => graph.get(id) ?? [];
  const names = new Map(tasks.map((t) => [t.id, t.slug]));
  names.set(own.id, own.slug);

  function walk(id, path) {
    if (id === own.id && path.length > 0) return path;
    if (path.includes(id)) return null;
    for (const next of prerequisitesOf(id)) {
      const found = walk(next, [...path, id]);
      if (found) return found;
    }
    return null;
  }

  const path = walk(own.id, []);
  return path ? [...path, own.id].map((id) => names.get(id)) : null;
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const CATEGORY_PATTERN = /^[a-z][a-z_]*$/;
const LINK_PATTERN = /^https?:\/\/\S+$/;

function deadlineProblem(data) {
  const type = data.deadline_type ?? 'none';
  if (type === 'arrival_relative' && !Number.isInteger(data.deadline_days_offset)) {
    return 'A deadline relative to arrival needs a number of days';
  }
  return type === 'fixed_date' && !data.fixed_deadline_date ? 'A fixed deadline needs a date' : undefined;
}

function linksProblem(data) {
  const links = data.official_links ?? [];
  if (links.length > MAX_LINKS) return `At most ${MAX_LINKS} links`;
  const broken = links.some((l) => !l.label || !LINK_PATTERN.test(l.url ?? ''));
  return broken ? 'Each link needs a label and an http or https address' : undefined;
}

/*
 * #180: the rules on the task's own fields, one small check each (the single validate() had a
 * complexity of 33), in the backend's order. Each returns the message for a broken rule, or undefined.
 */
const FIELD_RULES = [
  (data) => (!text(data.title) || text(data.title).length > MAX_TITLE_LENGTH ? 'Enter a title' : undefined),
  (data) => (text(data.short_description) ? undefined : 'Enter a short description'),
  (data) =>
    CATEGORY_PATTERN.test(data.category ?? '') && data.category !== 'personal' ? undefined : 'Choose a category',
  (data) => (PRIORITY_GROUPS.some((g) => g.value === data.priority_group) ? undefined : 'Choose a group'),
  deadlineProblem,
  (data) => ((data.required_documents ?? []).length > MAX_DOCUMENTS ? `At most ${MAX_DOCUMENTS} documents` : undefined),
  linksProblem,
];

function refuse(message) {
  throw new ApiError(UNPROCESSABLE, message);
}

async function checkPlace(data, own) {
  if (data.place_id == null) return;
  const place = (await listPlaces()).find((p) => p.id === data.place_id);
  if (!place) refuse('The place does not exist');
  // A turned off place keeps the tasks already linked to it, but gets no new links.
  if (!place.is_active && data.place_id !== own.place_id) refuse('The place is turned off');
}

async function checkReferences(schoolIds, prerequisiteIds, tasks, own) {
  const known = new Set((await listSchools()).map((s) => s.id));
  if (schoolIds.some((id) => !known.has(id))) refuse('A school does not exist');
  const existing = new Set(tasks.map((t) => t.id));
  if (prerequisiteIds.some((id) => id !== own.id && !existing.has(id))) refuse('A prerequisite task does not exist');
  const loop = findLoop(tasks, own, prerequisiteIds);
  if (loop) refuse(`Dependency loop: ${loop.join(' → ')}`);
}

function textFields(data) {
  return {
    title: text(data.title),
    short_description: text(data.short_description),
    full_description: text(data.full_description) || null,
    source_url: text(data.source_url) || null,
  };
}

// Only the deadline type's own field is kept; the other is cleared.
function deadlineFields(data) {
  const type = data.deadline_type ?? 'none';
  return {
    deadline_type: type,
    deadline_days_offset: type === 'arrival_relative' ? data.deadline_days_offset : null,
    fixed_deadline_date: type === 'fixed_date' ? data.fixed_deadline_date : null,
  };
}

function toRecord(data, schoolIds, prerequisiteIds) {
  const { title, short_description, full_description, source_url } = textFields(data);
  return {
    title,
    short_description,
    full_description,
    category: data.category,
    priority_group: data.priority_group,
    estimated_time_minutes: data.estimated_time_minutes ?? null,
    is_international_only: Boolean(data.is_international_only),
    is_application: Boolean(data.is_application),
    place_id: data.place_id ?? null,
    ...deadlineFields(data),
    required_documents: data.required_documents ?? [],
    official_links: data.official_links ?? [],
    source_url,
    school_ids: schoolIds.sort((a, b) => a - b),
    prerequisite_ids: prerequisiteIds.sort((a, b) => a - b),
  };
}

const unique = (ids) => [...new Set(ids ?? [])];

async function validate(data, tasks, own) {
  for (const rule of FIELD_RULES) {
    const problem = rule(data);
    if (problem) refuse(problem);
  }
  await checkPlace(data, own);
  const schoolIds = unique(data.school_ids);
  const prerequisiteIds = unique(data.prerequisite_ids);
  await checkReferences(schoolIds, prerequisiteIds, tasks, own);
  return toRecord(data, schoolIds, prerequisiteIds);
}

function stamp() {
  return { updated_at: new Date().toISOString(), updated_by_email: ADMIN_EMAIL };
}

function find(tasks, id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  return task;
}

/** Every library task, for the admin list. */
export async function listTasks() {
  await simulateLatency();
  return readTasks();
}

export async function createTask(data) {
  await simulateLatency();
  const tasks = readTasks();
  let slug = data.slug;
  if (slug && tasks.some((t) => t.slug === slug)) {
    throw new ApiError(CONFLICT, 'That slug is already used');
  }
  slug = slug || freeSlug(tasks, slugify(data.title ?? ''));
  const id = Math.max(0, ...tasks.map((t) => t.id)) + 1;
  const task = {
    id,
    slug,
    last_verified_at: null,
    is_active: true,
    ...(await validate(data, tasks, { id, slug })),
    ...stamp(),
  };
  saveTasks([...tasks, task]);
  return task;
}

export async function updateTask(id, data) {
  await simulateLatency();
  const tasks = readTasks();
  const current = find(tasks, id);
  const updated = { ...current, ...(await validate(data, tasks, current)), ...stamp() };
  saveTasks(tasks.map((t) => (t.id === id ? updated : t)));
  return updated;
}

export async function setTaskActive(id, isActive) {
  await simulateLatency();
  const tasks = readTasks();
  const updated = { ...find(tasks, id), is_active: Boolean(isActive), ...stamp() };
  saveTasks(tasks.map((t) => (t.id === id ? updated : t)));
  return updated;
}

export async function verifyTask(id) {
  await simulateLatency();
  const tasks = readTasks();
  const updated = { ...find(tasks, id), last_verified_at: new Date().toISOString(), ...stamp() };
  saveTasks(tasks.map((t) => (t.id === id ? updated : t)));
  return updated;
}

/** Test helper: forget the stored tasks. */
export function resetMockTasks() {
  removeStorage(localStorage, TASKS_KEY);
}
