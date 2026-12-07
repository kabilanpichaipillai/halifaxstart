import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  createSchool,
  listSchools,
  setSchoolActive,
  updateSchool,
} from './httpSchoolsAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpSchoolsAdminApi', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('GETs every school with cookies', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, [{ id: 1 }]));

    const schools = await listSchools();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/schools');
    expect(init).toMatchObject({ method: 'GET', credentials: 'include' });
    expect(schools).toEqual([{ id: 1 }]);
  });

  it('POSTs a new school as JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 9 }));

    await createSchool({ name: 'Test College', short_name: 'TC' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/schools');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'Test College', short_name: 'TC' });
  });

  it('PUTs an update to the school id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 3 }));

    await updateSchool(3, { name: 'New name', short_name: 'NN' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/schools/3');
    expect(init.method).toBe('PUT');
  });

  it('PATCHes the active flag', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 3, is_active: false }));

    await setSchoolActive(3, false);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/schools/3/active');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ is_active: false });
  });

  it('turns a 409 into an ApiError with the server message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { detail: 'That short name is already used' }),
    );

    const attempt = createSchool({ name: 'X', short_name: 'DAL' });

    await expect(attempt).rejects.toBeInstanceOf(ApiError);
    await expect(attempt).rejects.toMatchObject({
      message: 'That short name is already used',
    });
  });
});