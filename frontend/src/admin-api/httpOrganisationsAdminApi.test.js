import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  createInvite,
  createOrganisation,
  listOrganisations,
  updateOrganisation,
} from './httpOrganisationsAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpOrganisationsAdminApi', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('GETs every organisation with cookies', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, [{ id: 1 }]));
    const orgs = await listOrganisations();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/organisations');
    expect(init).toMatchObject({ method: 'GET', credentials: 'include' });
    expect(orgs).toEqual([{ id: 1 }]);
  });

  it('POSTs a new organisation as JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 9 }));
    await createOrganisation({ name: 'Test', school_id: 1, type: 'other' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/organisations');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'Test', school_id: 1, type: 'other' });
  });

  it('PUTs an update to the organisation id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 3 }));
    await updateOrganisation(3, { name: 'New' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/organisations/3');
    expect(init.method).toBe('PUT');
  });

  it('POSTs an invite for an email', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { invite_url: 'x' }));
    await createInvite(3, 'a@dal.ca');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/admin/organisations/3/invites');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'a@dal.ca' });
  });

  it('turns a 409 into an ApiError with the server message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { detail: 'Already there' }));
    const attempt = createOrganisation({ name: 'X' });
    await expect(attempt).rejects.toBeInstanceOf(ApiError);
    await expect(attempt).rejects.toMatchObject({ message: 'Already there' });
  });
});
