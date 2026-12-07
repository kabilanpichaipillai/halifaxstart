import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAddress, getAddress, saveAddress, suggestAddresses } from './httpAddressApi';
import { ApiError } from './ApiError';

const HOME = '1234 Barrington Street, Halifax, NS B3J 1Y9';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP address API (#15 contract)', () => {
  it('GETs the saved address with cookies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { address: HOME }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getAddress()).resolves.toBe(HOME);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/profile/address', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('PUTs the address and returns it as saved', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { address: HOME }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(saveAddress(HOME)).resolves.toBe(HOME);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/profile/address', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: HOME }),
    });
  });

  it('DELETEs to clear it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { address: null }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(clearAddress()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/profile/address', {
      method: 'DELETE',
      credentials: 'include',
    });
  });

  it('asks for suggestions with the query in the URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { suggestions: [HOME] }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(suggestAddresses('1234 Barr')).resolves.toEqual([HOME]);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/profile/address/suggestions?q=1234+Barr', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('turns a refusal into an ApiError with the reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(respond(422, { detail: "Please don't include a SIN" })),
    );

    await expect(saveAddress('046 454 286')).rejects.toEqual(
      new ApiError(422, "Please don't include a SIN"),
    );
  });
});
