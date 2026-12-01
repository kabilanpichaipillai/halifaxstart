import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  createConsulate,
  listConsulates,
  setConsulateActive,
  updateConsulate,
} from './httpConsulatesAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpConsulatesAdminApi (#64, A4)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: 3 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['lists', () => listConsulates(), 'GET', '', undefined],
    ['adds', () => createConsulate({ city: 'Ottawa' }), 'POST', '', { city: 'Ottawa' }],
    ['edits', () => updateConsulate(3, { city: 'Ottawa' }), 'PUT', '/3', { city: 'Ottawa' }],
    ['turns off', () => setConsulateActive(3, false), 'PATCH', '/3/active', { is_active: false }],
  ])('%s with the session cookie', async (_name, call, method, path, body) => {
    await expect(call()).resolves.toEqual({ id: 3 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/admin/consulates${path}`);
    expect(init).toMatchObject({ method, credentials: 'include' });
    expect(init.body && JSON.parse(init.body)).toEqual(body);
  });

  it("passes on the API's own error message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { detail: 'That country already has a consulate' }),
    );

    const error = await createConsulate({}).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'That country already has a consulate' });
  });

  it('never shows a raw validation list as the message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { detail: [{ msg: 'bad' }] }));

    await expect(updateConsulate(3, {})).rejects.toMatchObject({
      status: 422,
      message: 'Request failed',
    });
  });
});
