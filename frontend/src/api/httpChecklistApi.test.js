import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addPersonalTask,
  getChecklist,
  updatePersonalTaskStatus,
  updateTaskStatus,
} from './httpChecklistApi';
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

describe('HTTP checklist API (backend contract)', () => {
  it('GETs /api/v1/checklist with cookies', async () => {
    const body = { display_name: null, tasks: [] };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getChecklist()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('PATCHes the status of a library task and of a personal task', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, { id: 5, status: 'done', unlocked: [] }))
      .mockResolvedValueOnce(respond(200, { id: 2, status: 'done', unlocked: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await updateTaskStatus(5, 'done');
    await updatePersonalTaskStatus(2, 'done');

    const options = {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'done' }),
    };
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/checklist/tasks/5', options);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/checklist/personal-tasks/2', options);
  });

  it('POSTs a new personal task (#21)', async () => {
    const created = { id: 3, title: 'Buy winter boots', is_personal: true };
    const fetchMock = vi.fn().mockResolvedValue(respond(201, created));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      addPersonalTask({ title: 'Buy winter boots', due_date: '2026-11-15', notes: 'Size 9' }),
    ).resolves.toEqual(created);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/personal-tasks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Buy winter boots', due_date: '2026-11-15', notes: 'Size 9' }),
    });
  });

  it('sends null and empty notes for the optional fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(201, {}));
    vi.stubGlobal('fetch', fetchMock);

    await addPersonalTask({ title: 'Call home' });

    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ title: 'Call home', due_date: null, notes: '' }),
    );
  });

  it('turns a 422 (bad task) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422, { detail: 'Invalid task' })));

    await expect(addPersonalTask({ title: '' })).rejects.toMatchObject({ status: 422 });
  });

  it('turns a 409 (onboarding not finished) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(409, { detail: 'Finish onboarding' })));

    const error = await getChecklist().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'Finish onboarding' });
  });
});
