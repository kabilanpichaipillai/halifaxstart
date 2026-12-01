import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleReport, listReports } from './httpReportsAdminApi';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP report queue API (#112, A5)', () => {
  it('GETs one tab of the queue with cookies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, []));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listReports('resolved')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/admin/reports?status=resolved', {
      method: 'GET',
      credentials: 'include',
      headers: undefined,
      body: undefined,
    });
  });

  it('PATCHes the action and returns the handled row', async () => {
    const row = { id: 4, status: 'dismissed', action_taken: 'dismissed' };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, row));
    vi.stubGlobal('fetch', fetchMock);

    await expect(handleReport(4, 'dismiss')).resolves.toEqual(row);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/admin/reports/4', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'dismiss' }),
    });
  });

  it('keeps the 409 message when another admin got there first', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(respond(409, { detail: 'This report was already handled' })),
    );

    await expect(handleReport(4, 'resolve')).rejects.toMatchObject({
      status: 409,
      message: 'This report was already handled',
    });
  });
});
