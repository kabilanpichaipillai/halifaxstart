import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  createPlace,
  listPlaces,
  setPlaceActive,
  updatePlace,
} from './httpPlacesAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpPlacesAdminApi (#56, A2)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: 3 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['lists', () => listPlaces(), 'GET', '', undefined],
    ['adds', () => createPlace({ name: 'A' }), 'POST', '', { name: 'A' }],
    ['edits', () => updatePlace(3, { name: 'A' }), 'PUT', '/3', { name: 'A' }],
    ['turns off', () => setPlaceActive(3, false), 'PATCH', '/3/active', { is_active: false }],
  ])('%s with the session cookie', async (_name, call, method, path, body) => {
    await expect(call()).resolves.toEqual({ id: 3 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/admin/places${path}`);
    expect(init).toMatchObject({ method, credentials: 'include' });
    expect(init.body && JSON.parse(init.body)).toEqual(body);
  });

  it("passes on the API's own error message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { detail: 'A place with that name and address already exists' }),
    );

    const error = await createPlace({}).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      message: 'A place with that name and address already exists',
    });
  });

  it('never shows a raw validation list as the message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { detail: [{ msg: 'bad' }] }));

    await expect(updatePlace(3, {})).rejects.toMatchObject({
      status: 422,
      message: 'Request failed',
    });
  });
});
