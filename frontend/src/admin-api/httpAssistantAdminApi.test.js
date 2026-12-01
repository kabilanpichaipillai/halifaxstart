import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  getSummary,
  listUnanswered,
  setAddressed,
  setDailyLimit,
} from './httpAssistantAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpAssistantAdminApi (#52b, A7)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['reads the summary', () => getSummary(), 'GET', '/summary', undefined],
    ['lists open questions', () => listUnanswered(), 'GET', '/unanswered', undefined],
    [
      'lists addressed ones too',
      () => listUnanswered(true),
      'GET',
      '/unanswered?include_addressed=true',
      undefined,
    ],
    [
      'marks addressed',
      () => setAddressed(4, true),
      'PATCH',
      '/unanswered/4',
      { is_addressed: true },
    ],
    ['undoes it', () => setAddressed(4, false), 'PATCH', '/unanswered/4', { is_addressed: false }],
    ['changes the limit', () => setDailyLimit(12), 'PUT', '/limit', { limit: 12 }],
  ])('%s with the session cookie', async (_name, call, method, path, body) => {
    await expect(call()).resolves.toEqual({ ok: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/admin/assistant${path}`);
    expect(init).toMatchObject({ method, credentials: 'include' });
    expect(init.body && JSON.parse(init.body)).toEqual(body);
  });

  it("passes on the API's own error message", async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: 'Question not found' }));

    const error = await setAddressed(99, true).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: 'Question not found' });
  });

  it('falls back to the default message when the detail is a list', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { detail: [{ msg: 'bad' }] }));

    const error = await setDailyLimit(0).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
  });
});
