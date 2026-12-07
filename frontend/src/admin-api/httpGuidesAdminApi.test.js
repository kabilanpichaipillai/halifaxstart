import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/ApiError';
import { createGuide, getGuide, listGuides, updateGuide } from './httpGuidesAdminApi';

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('httpGuidesAdminApi (#110/#23b, A9)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { id: 3 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { name: 'lists', call: () => listGuides(), method: 'GET', path: '', body: undefined },
    { name: 'reads', call: () => getGuide(3), method: 'GET', path: '/3', body: undefined },
    {
      name: 'creates',
      call: () => createGuide({ task_id: 9 }),
      method: 'POST',
      path: '',
      body: { task_id: 9 },
    },
    {
      name: 'edits',
      call: () => updateGuide(3, { title: 'A' }),
      method: 'PUT',
      path: '/3',
      body: { title: 'A' },
    },
  ])('$name with the session cookie', async ({ call, method, path, body }) => {
    await expect(call()).resolves.toEqual({ id: 3 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/admin/guides${path}`);
    expect(init).toMatchObject({ method, credentials: 'include' });
    expect(init.body && JSON.parse(init.body)).toEqual(body);
  });

  it("passes on the API's own message, e.g. a content rule naming the step", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, { detail: 'guide sin step a goes to unknown step x' }),
    );

    await expect(updateGuide(1, {})).rejects.toMatchObject({
      status: 422,
      message: 'guide sin step a goes to unknown step x',
    });
  });

  // The request schema answers with a list of problems; the editor must say which field and why,
  // instead of "We couldn't save that".
  it('turns a schema 422 into the step, field and reason', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        detail: [
          {
            loc: ['body', 'steps', 3, 'link', 'url'],
            msg: "String should match pattern '^https?://'",
          },
          { loc: ['body', 'title'], msg: 'String should have at most 255 characters' },
        ],
      }),
    );

    const error = await createGuide({}).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
    expect(error.message).toBe(
      "Step 4 › link › url: String should match pattern '^https?://'. Title: String should have at most 255 characters.",
    );
  });

  it('keeps the default message when there is no detail', async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, null));

    await expect(listGuides()).rejects.toMatchObject({ status: 500, message: 'Request failed' });
  });
});
