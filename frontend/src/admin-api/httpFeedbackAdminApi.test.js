import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFeedbackRanking, getTaskFeedbackDetail } from './httpFeedbackAdminApi';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP feedback ranking API (#49, backend contract)', () => {
  it('GETs the ranking with cookies', async () => {
    const body = { min_responses: 3, ranked: [], not_enough_data: [] };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getFeedbackRanking()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/admin/feedback', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it("GETs one task's comments with cookies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { comments: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await getTaskFeedbackDetail(7);

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/admin/feedback/tasks/7', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it.each([403, 404])('turns a %i into an ApiError', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(status, { detail: 'No' })));

    await expect(getTaskFeedbackDetail(7)).rejects.toMatchObject({ status });
  });
});
