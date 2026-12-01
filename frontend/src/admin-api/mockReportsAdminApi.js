import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { ApiError } from '../api/ApiError';
import { getCurrentUser } from '../api/mockAuthApi';
import { MOCK_TASK_LIBRARY } from '../api/mockTaskLibrary';
import { REPORT_ACTIONS, REPORT_TABS } from './httpReportsAdminApi';
import { CONFLICT, NOT_FOUND, UNPROCESSABLE } from '../api/statusCodes';
import { DAY_MS } from '../utils/time';
import { ISO_DATE_TIME_LENGTH } from '../utils/dates';
import { latency } from '../api/mockLatency';

/*
 * #112 (A5): in-browser stand-in for the admin report queue (contract in httpReportsAdminApi.js),
 * with the backend's rules. Reports are kept in this browser's storage. Hide only files the
 * report here; the real backend also turns the task off for students.
 */

const REPORTS_KEY = 'hfx.mock.adminReports';
const LATENCY_MS = latency();

// What hide/resolve/dismiss do, as in app/services/problem_reports.py OUTCOMES.
const OUTCOMES = {
  resolve: { status: 'resolved', action_taken: 'resolved' },
  dismiss: { status: 'dismissed', action_taken: 'dismissed' },
  hide: { status: 'resolved', action_taken: 'hidden' },
};

async function simulateLatency() {
  if (LATENCY_MS) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function taskRef(slug) {
  const task = MOCK_TASK_LIBRARY.find((item) => item.slug === slug);
  return { id: task.id, title: task.title };
}

// UTC without a zone, like the backend.
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, ISO_DATE_TIME_LENGTH);

// #180: one object instead of five positional arguments, so each seed report names its fields.
function openReport({ id, slug, reason, comment, ageDays }) {
  return {
    id,
    task: taskRef(slug),
    reason,
    comment,
    status: 'open',
    created_at: daysAgo(ageDays),
    updated_at: daysAgo(ageDays),
    action_taken: null,
    handled_by_email: null,
    resolved_at: null,
  };
}

function initialReports() {
  return [
    openReport({
      id: 1,
      slug: 'sin',
      reason: 'wrong_information',
      comment: 'The office moved to Barrington Street',
      ageDays: 2,
    }),
    openReport({
      id: 2,
      slug: 'phone-plan',
      reason: 'scam',
      comment: 'The linked store asks for a deposit by e-transfer',
      ageDays: 0.2,
    }),
    openReport({
      id: 3,
      slug: 'tenant-rights',
      reason: 'other',
      comment: 'The page is missing the rent increase cap',
      ageDays: 5,
    }),
  ];
}

function load() {
  try {
    return JSON.parse(readStorage(localStorage, REPORTS_KEY)) ?? initialReports();
  } catch {
    return initialReports();
  }
}

function save(reports) {
  writeStorage(localStorage, REPORTS_KEY, JSON.stringify(reports));
}

export async function listReports(status) {
  await simulateLatency();
  if (!REPORT_TABS.some((tab) => tab.value === status)) throw new ApiError(UNPROCESSABLE, 'Unknown tab');
  return load()
    .filter((report) => report.status === status)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function handleReport(id, action) {
  await simulateLatency();
  if (!REPORT_ACTIONS.includes(action)) throw new ApiError(UNPROCESSABLE, 'Unknown action');
  const admin = await getCurrentUser();
  const reports = load();
  const report = reports.find((item) => item.id === id);
  if (!report) throw new ApiError(NOT_FOUND, 'Report not found');
  if (report.status !== 'open') throw new ApiError(CONFLICT, 'This report was already handled');

  const now = new Date().toISOString().slice(0, ISO_DATE_TIME_LENGTH);
  Object.assign(report, OUTCOMES[action], {
    handled_by_email: admin.email,
    resolved_at: now,
    updated_at: now,
  });
  save(reports);
  return report;
}

/** Test helper: back to the seeded open reports. */
export function resetMockReports() {
  removeStorage(localStorage, REPORTS_KEY);
}
