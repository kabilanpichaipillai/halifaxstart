import { readStorage, writeStorage } from '../utils/storage';
import { checkGuidePayload } from '../validation/guide';
import { ApiError } from '../api/ApiError';
import { getCurrentUser } from '../api/mockAuthApi';
import { listTasks } from './mockTasksAdminApi';
import { CONFLICT, FORBIDDEN, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';

/*
 * #110/#23b (A9): in-browser stand-in for the admin guide endpoints (contract in
 * httpGuidesAdminApi.js), with the server's content rules (checkGuidePayload). It starts from the
 * seeded guides (backend/app/seed/data/guides.json) and keeps changes in this browser's storage.
 * Guides belong to the admin mock's tasks (mockTasksAdminApi), so the console agrees with itself.
 */

const RECORDS_KEY = 'hfx.mock.guideRecords';
// The seeded guides, when backend/ is next to frontend/ (dev and tests). The Docker web image is
// built from frontend/ alone and always uses the real API, so there the mock simply starts empty.
const seedFiles = import.meta.glob('../../../backend/app/seed/data/guides.json', {
  eager: true,
  import: 'default',
});
const seededGuides = Object.values(seedFiles)[0] ?? [];
const GUIDE_FIELDS = [
  'title',
  'back_label',
  'finished_message',
  'finished_title',
  'finished_body',
  'steps',
];

// The seeded guides name the backend's task slugs; the admin mock's tasks use their own.
const SEEDED_TASK_SLUGS = { sin: 'apply-for-a-sin' };

async function tasksById() {
  return new Map((await listTasks()).map((task) => [task.id, task]));
}

async function initialRecords() {
  const tasks = [...(await tasksById()).values()];
  return seededGuides.map((guide, index) => ({
    id: index + 1,
    slug: guide.slug,
    task_id: tasks.find((task) => task.slug === (SEEDED_TASK_SLUGS[guide.task] ?? guide.task)).id,
    title: guide.title,
    back_label: guide.back_label,
    finished_message: guide.finished_message,
    finished_title: guide.finished_title,
    finished_body: guide.finished_body ?? [],
    steps: guide.steps,
    is_active: true,
    version: 1,
    updated_at: null,
  }));
}

async function readRecords() {
  try {
    return JSON.parse(readStorage(localStorage, RECORDS_KEY)) ?? (await initialRecords());
  } catch {
    return initialRecords();
  }
}

function saveRecords(records) {
  writeStorage(localStorage, RECORDS_KEY, JSON.stringify(records));
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user?.is_admin) throw new ApiError(FORBIDDEN, 'Not allowed');
}

function row(record, tasks) {
  const { id, slug, title, is_active, version, updated_at } = record;
  const task = tasks.get(record.task_id);
  return {
    id,
    slug,
    task: { id: task.id, title: task.title },
    title,
    step_count: record.steps.length,
    is_active,
    version,
    updated_at,
  };
}

function out(record, tasks) {
  const { back_label, finished_message, finished_title, finished_body, steps } = record;
  return {
    ...row(record, tasks),
    back_label,
    finished_message,
    finished_title,
    finished_body,
    steps,
  };
}

function content(body) {
  const problem = checkGuidePayload(body);
  if (problem) throw new ApiError(UNPROCESSABLE, `guide ${problem}`);
  return Object.fromEntries(GUIDE_FIELDS.map((field) => [field, body[field]]));
}

function findRecord(records, id) {
  const record = records.find((r) => r.id === Number(id));
  if (!record) throw new ApiError(NOT_FOUND, 'Guide not found');
  return record;
}

export async function listGuides() {
  await requireAdmin();
  const tasks = await tasksById();
  return (await readRecords())
    .map((record) => row(record, tasks))
    .sort((a, b) => a.title.localeCompare(b.title, 'en'));
}

export async function getGuide(id) {
  await requireAdmin();
  return out(findRecord(await readRecords(), id), await tasksById());
}

export async function createGuide({ task_id: taskId, ...body }) {
  await requireAdmin();
  const records = await readRecords();
  const tasks = await tasksById();
  const task = tasks.get(Number(taskId));
  if (!task) throw new ApiError(NOT_FOUND, 'Task not found');
  if (records.some((r) => r.task_id === task.id))
    throw new ApiError(CONFLICT, 'That task already has a guide');
  const record = {
    id: Math.max(0, ...records.map((r) => r.id)) + 1,
    slug: task.slug,
    task_id: task.id,
    ...content(body),
    is_active: true,
    version: 1,
    updated_at: new Date().toISOString(),
  };
  saveRecords([...records, record]);
  return out(record, tasks);
}

export async function updateGuide(id, body) {
  await requireAdmin();
  const records = await readRecords();
  const record = findRecord(records, id);
  const updated = {
    ...record,
    ...content(body),
    version: record.version + 1,
    updated_at: new Date().toISOString(),
  };
  saveRecords(records.map((r) => (r.id === record.id ? updated : r)));
  return out(updated, await tasksById());
}
