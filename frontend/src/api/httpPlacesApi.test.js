import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPlace } from './httpPlacesApi';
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

describe('HTTP places API (#57 place page contract)', () => {
  it('GETs one place by id with cookies', async () => {
    const body = { id: 'service-canada-halifax', name: 'Service Canada Centre' };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getPlace('service-canada-halifax')).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/places/service-canada-halifax', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('turns a missing place (404) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404, { detail: 'Not found' })));

    const error = await getPlace('nowhere').catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
  });
});
