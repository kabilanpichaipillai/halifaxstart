import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './ApiError';
import * as assistantAdmin from '../admin-api/httpAssistantAdminApi';
import * as assistant from './httpAssistantApi';
import * as auth from './httpAuthApi';
import * as checklist from './httpChecklistApi';
import * as consulatesAdmin from '../admin-api/httpConsulatesAdminApi';
import * as emergencyAdmin from '../admin-api/httpEmergencyAdminApi';
import * as feedbackAdmin from '../admin-api/httpFeedbackAdminApi';
import * as guide from './httpGuideApi';
import * as guidesAdmin from '../admin-api/httpGuidesAdminApi';
import * as organisationsAdmin from '../admin-api/httpOrganisationsAdminApi';
import * as placesAdmin from '../admin-api/httpPlacesAdminApi';
import * as reportsAdmin from '../admin-api/httpReportsAdminApi';
import * as schoolsAdmin from '../admin-api/httpSchoolsAdminApi';
import * as tasksAdmin from '../admin-api/httpTasksAdminApi';

/*
 * #179: what every http*Api.js client does with a request and a failed response, so their copied
 * fetch wrappers can become one shared helper without any client changing. One row per client:
 * a call that sends a JSON body, the URL and method it must use, and the body it must send.
 */
const CLIENTS = [
  ['assistant admin', () => assistantAdmin.setDailyLimit(20), '/api/v1/admin/assistant/limit', 'PUT', { limit: 20 }],
  ['assistant', () => assistant.askQuestion('Where?'), '/api/v1/assistant/conversation/messages', 'POST', { question: 'Where?' }],
  ['auth', () => auth.checkInvite('t'), '/api/v1/auth/invite/check', 'POST', { token: 't' }],
  ['checklist', () => checklist.updateTaskStatus(3, 'done'), '/api/v1/checklist/tasks/3', 'PATCH', { status: 'done' }],
  ['consulates admin', () => consulatesAdmin.setConsulateActive(4, true), '/api/v1/admin/consulates/4/active', 'PATCH', { is_active: true }],
  ['emergency admin', () => emergencyAdmin.createContact({ name: 'A' }), '/api/v1/admin/emergency-contacts', 'POST', { name: 'A' }],
  ['guide', () => guide.saveProgress(5, { step: 's', answers: {} }), '/api/v1/checklist/tasks/5/guide', 'PUT', { step: 's', answers: {} }],
  ['guides admin', () => guidesAdmin.createGuide({ title: 'G' }), '/api/v1/admin/guides', 'POST', { title: 'G' }],
  ['organisations admin', () => organisationsAdmin.createInvite(6, 'a@b.ca'), '/api/v1/admin/organisations/6/invites', 'POST', { email: 'a@b.ca' }],
  ['places admin', () => placesAdmin.setPlaceActive(7, false), '/api/v1/admin/places/7/active', 'PATCH', { is_active: false }],
  ['reports admin', () => reportsAdmin.handleReport(8, 'resolve'), '/api/v1/admin/reports/8', 'PATCH', { action: 'resolve' }],
  ['schools admin', () => schoolsAdmin.setSchoolActive(9, true), '/api/v1/admin/schools/9/active', 'PATCH', { is_active: true }],
  ['tasks admin', () => tasksAdmin.createTask({ title: 'T' }), '/api/v1/admin/tasks', 'POST', { title: 'T' }],
];

// Calls without a body, which must send no Content-Type and no body.
const BODYLESS = [
  ['assistant admin', () => assistantAdmin.getSummary(), '/api/v1/admin/assistant/summary'],
  ['checklist', () => checklist.getChecklist(), '/api/v1/checklist'],
  ['feedback admin', () => feedbackAdmin.getTaskFeedbackDetail(2), '/api/v1/admin/feedback/tasks/2'],
  ['guide', () => guide.getGuide(5), '/api/v1/checklist/tasks/5/guide'],
  ['schools admin', () => schoolsAdmin.listSchools(), '/api/v1/admin/schools'],
];

const ALL = [...CLIENTS.map(([name, call]) => [name, call]), ['feedback admin', () => feedbackAdmin.getFeedbackRanking()]];

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
    json: body === undefined ? async () => Promise.reject(new SyntaxError('not JSON')) : async () => body,
  };
}

describe('http clients (#179)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(CLIENTS)('%s sends its JSON body with the cookies', async (_, call, url, method, body) => {
    fetchMock.mockResolvedValue(response(200, { ok: true }));

    await expect(call()).resolves.toEqual({ ok: true });

    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(init.method).toBe(method);
    expect(init.credentials).toBe('include');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it.each(BODYLESS)('%s sends a GET with the cookies and no body', async (_, call, url) => {
    fetchMock.mockResolvedValue(response(200, []));

    await call();

    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(init.headers?.['Content-Type']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it.each(ALL)('%s turns a string detail into the error message', async (_, call) => {
    fetchMock.mockResolvedValue(response(409, { detail: 'Already handled' }));

    const error = await call().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'Already handled' });
  });

  it.each(ALL.filter(([name]) => name !== 'guides admin'))(
    '%s gives the default message for a list detail',
    async (_, call) => {
      fetchMock.mockResolvedValue(response(422, { detail: [{ loc: ['body', 'x'], msg: 'bad' }] }));

      await expect(call()).rejects.toMatchObject({ status: 422, message: 'Request failed' });
    },
  );

  it('guides admin names each schema problem from a list detail', async () => {
    fetchMock.mockResolvedValue(response(422, { detail: [{ loc: ['body', 'title'], msg: 'too short' }] }));

    await expect(guidesAdmin.createGuide({})).rejects.toMatchObject({ status: 422, message: expect.stringContaining('too short') });
  });

  it.each(ALL)('%s keeps the status when the error body is not JSON', async (_, call) => {
    fetchMock.mockResolvedValue(response(502));

    await expect(call()).rejects.toMatchObject({ status: 502, message: 'Request failed' });
  });

  it.each([
    ['auth', () => auth.logIn({ email: 'a@b.ca', password: 'x', rememberMe: false })],
    ['assistant', () => assistant.askQuestion('Where?')],
  ])('%s reads Retry-After from the header', async (_, call) => {
    fetchMock.mockResolvedValue(response(429, { detail: 'Too many' }, { 'Retry-After': '42' }));

    await expect(call()).rejects.toMatchObject({ status: 429, retryAfter: 42 });
  });

  it('auth falls back to retry_after in the body', async () => {
    fetchMock.mockResolvedValue(response(429, { detail: 'Too many', retry_after: 17 }));

    await expect(auth.resendVerification('a@b.ca')).rejects.toMatchObject({ retryAfter: 17 });
  });

  it('assistant ignores retry_after in the body', async () => {
    fetchMock.mockResolvedValue(response(429, { detail: 'Too many', retry_after: 17 }));

    await expect(assistant.askQuestion('Where?')).rejects.toMatchObject({ retryAfter: 0 });
  });

  it.each(CLIENTS.filter(([name]) => !['auth', 'assistant'].includes(name)))(
    '%s sets no retry time',
    async (_, call) => {
      fetchMock.mockResolvedValue(response(429, { detail: 'Too many' }, { 'Retry-After': '42' }));

      await expect(call()).rejects.toMatchObject({ status: 429, retryAfter: 0 });
    },
  );
});
