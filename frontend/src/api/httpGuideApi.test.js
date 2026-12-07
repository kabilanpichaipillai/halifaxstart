import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishGuide, getGuide, saveProgress } from './httpGuideApi';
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

describe('HTTP guide API (#23 backend contract)', () => {
  it("GETs the task's guide with cookies", async () => {
    const guide = { task_id: 1, steps: [], progress: { step: 'about', answers: {} } };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, guide));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getGuide(1)).resolves.toEqual(guide);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1/guide', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('PUTs the step and answers', async () => {
    const progress = { step: 'documents', answers: { 'study-permit': 'yes' }, status: 'in_progress' };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, progress));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      saveProgress(1, { step: 'documents', answers: { 'study-permit': 'yes' } }),
    ).resolves.toEqual(progress);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1/guide', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: 'documents', answers: { 'study-permit': 'yes' } }),
    });
  });

  it('POSTs finish and returns the new status and what unlocked', async () => {
    const result = { id: 1, status: 'applied', unlocked: [{ id: 3, title: 'Open a bank account' }] };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, result));
    vi.stubGlobal('fetch', fetchMock);

    await expect(finishGuide(1)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1/guide/finish', {
      method: 'POST',
      credentials: 'include',
    });
  });

  it.each([
    [404, 'This task has no guide'],
    [409, "That step isn't open yet"],
    [422, 'Invalid answer'],
  ])('turns a %i into an ApiError with the message', async (status, detail) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(status, { detail })));

    const error = await getGuide(1).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.message).toBe(detail);
  });
});
