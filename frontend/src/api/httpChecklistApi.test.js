import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addPersonalTask,
  deletePersonalTask,
  getChecklist,
  getPersonalTask,
  getTask,
  getTaskFeedback,
  getVisitPack,
  reportProblem,
  saveTaskFeedback,
  setDocumentTick,
  updatePersonalTask,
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

  it('GETs a library task page with cookies (#18)', async () => {
    const body = { id: 1, title: 'Get a SIN', place: null };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getTask(1)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it("turns a 404 (task doesn't apply) into an ApiError", async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404, { detail: 'Task not found' })));

    await expect(getTask(7)).rejects.toMatchObject({ status: 404 });
  });

  it('PATCHes a document tick on a library task (#18)', async () => {
    const body = { id: 1, ticked_documents: ['Passport'] };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(setDocumentTick(1, 'Passport', true)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1/documents', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document: 'Passport', ticked: true }),
    });
  });

  it('PUTs an edited personal task and DELETEs one (#21)', async () => {
    const saved = { id: 3, title: 'Buy boots', due_date: null, notes: '', status: 'done' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respond(200, saved))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(updatePersonalTask(3, { title: 'Buy boots' })).resolves.toEqual(saved);
    await expect(deletePersonalTask(3)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/checklist/personal-tasks/3', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Buy boots', due_date: null, notes: '' }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/checklist/personal-tasks/3', {
      method: 'DELETE',
      credentials: 'include',
    });
  });

  it('turns a 404 on delete into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404, { detail: 'Task not found' })));

    await expect(deletePersonalTask(9)).rejects.toMatchObject({ status: 404 });
  });

  it('GETs one personal task with cookies (#21)', async () => {
    const body = { id: 3, title: 'Buy winter boots', due_date: null, notes: '', status: 'done' };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getPersonalTask(3)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/personal-tasks/3', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it("turns a 404 (missing or someone else's personal task) into an ApiError", async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404, { detail: 'Task not found' })));

    await expect(getPersonalTask(9)).rejects.toMatchObject({ status: 404 });
  });

  it('turns a 409 (onboarding not finished) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(409, { detail: 'Finish onboarding' })));

    const error = await getChecklist().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'Finish onboarding' });
  });
});

describe('HTTP task feedback API (#59)', () => {
  it('GETs the student answer with cookies', async () => {
    const body = { is_helpful: null, comment: null };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getTaskFeedback(5)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/5/feedback', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('PUTs the whole answer, with a null comment when there is none', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { is_helpful: true, comment: null }));
    vi.stubGlobal('fetch', fetchMock);

    await saveTaskFeedback(5, { is_helpful: true });

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/5/feedback', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_helpful: true, comment: null }),
    });
  });

  it('turns a 422 (long comment or a SIN) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422, { detail: 'Too long' })));

    await expect(saveTaskFeedback(5, { is_helpful: false, comment: 'x' })).rejects.toMatchObject({
      status: 422,
    });
  });
});

describe('HTTP report a problem API (#111)', () => {
  it('POSTs the reason and comment with cookies', async () => {
    const body = { id: 7, reason: 'other', comment: 'The office moved', status: 'open' };
    const fetchMock = vi.fn().mockResolvedValue(respond(201, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(reportProblem(5, { reason: 'other', comment: 'The office moved' })).resolves.toEqual(
      body,
    );
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/5/report', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'other', comment: 'The office moved' }),
    });
  });

  it('sends a null comment when there is none', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, {}));
    vi.stubGlobal('fetch', fetchMock);

    await reportProblem(5, { reason: 'scam' });

    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ reason: 'scam', comment: null }));
  });

  it('turns a 422 (Other without a comment, or a SIN) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422, { detail: 'Comment needed' })));

    await expect(reportProblem(5, { reason: 'other' })).rejects.toMatchObject({ status: 422 });
  });
});

describe('HTTP visit pack API (#55)', () => {
  it('GETs the visit pack with cookies', async () => {
    const body = { task_id: 1, title: 'SIN' };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, body));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getVisitPack(1)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/checklist/tasks/1/visit-pack', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('turns a 404 (no office to visit) into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404, { detail: 'No office' })));

    await expect(getVisitPack(3)).rejects.toMatchObject({ status: 404 });
  });
});
