import { afterEach, describe, expect, it, vi } from 'vitest';
import { askQuestion, getConversation, startNewConversation } from './httpAssistantApi';
import { ApiError } from './ApiError';

function respond(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function mockFetch(response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HTTP assistant API (#57 backend contract)', () => {
  it('GETs the current conversation with cookies', async () => {
    const body = { id: 7, messages: [] };
    const fetchMock = mockFetch(respond(200, body));

    await expect(getConversation()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/assistant/conversation', {
      method: 'GET',
      credentials: 'include',
    });
  });

  it('POSTs a question as JSON and returns the question and answer messages', async () => {
    const body = {
      question: { id: 1, role: 'student', text: 'Do I need a bus pass?', sources: [] },
      answer: {
        id: 2,
        role: 'assistant',
        text: 'Your school includes a U-Pass.',
        sources: [{ type: 'task', id: 7, label: 'Pick up your U-Pass' }],
      },
    };
    const fetchMock = mockFetch(respond(201, body));

    await expect(askQuestion('Do I need a bus pass?')).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/assistant/conversation/messages', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Do I need a bus pass?' }),
    });
  });

  it('POSTs to start a new conversation', async () => {
    const body = { id: 8, messages: [] };
    const fetchMock = mockFetch(respond(201, body));

    await expect(startNewConversation()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/assistant/conversations', {
      method: 'POST',
      credentials: 'include',
    });
  });

  it('turns the daily limit (429) into an ApiError with Retry-After', async () => {
    mockFetch(respond(429, { detail: 'Daily limit reached' }, { 'Retry-After': '3600' }));

    const error = await askQuestion('Hello').catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, message: 'Daily limit reached', retryAfter: 3600 });
  });

  it('turns a server error into an ApiError', async () => {
    mockFetch(respond(500, { detail: 'Server error' }));

    await expect(getConversation()).rejects.toMatchObject({ status: 500 });
  });

  it('lets a network failure through so the page can offer Retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(askQuestion('Hello')).rejects.toBeInstanceOf(TypeError);
  });
});
