import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEmergencyContacts } from './httpEmergencyApi';
import { ApiError } from './ApiError';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP emergency API (backend contract)', () => {
  it('GETs /api/v1/emergency with cookies so campus rows follow the school', async () => {
    const body = { school: null, contacts: [] };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getEmergencyContacts()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/emergency', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('turns a server error into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(500, { detail: 'Server error' })));

    const error = await getEmergencyContacts().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 500, message: 'Server error' });
  });

  it('lets a network failure through so the page can show the saved copy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(getEmergencyContacts()).rejects.toBeInstanceOf(TypeError);
  });
});
