import { afterEach, describe, expect, it, vi } from 'vitest';
import { askQuestion, getConversation } from './mockAssistantApi';

// The stand-in assistant also runs when the rest of the app uses the FastAPI backend.
vi.mock('./mode', () => ({ USE_MOCK_API: false }));

const SIN_QUESTION = 'What do I need to bring for my SIN appointment?';

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Fakes the real backend: who is signed in, and their checklist (ids as the DB assigned them). */
function fakeBackend({ email = 'student@dal.ca', checklist = [], checklistStatus = 200 } = {}) {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/v1/auth/me') {
      return email ? respond(200, { email, is_verified: true }) : respond(401, { detail: 'No' });
    }
    if (url === '/api/v1/checklist') {
      return checklistStatus === 200
        ? respond(200, { display_name: null, tasks: checklist })
        : respond(checklistStatus, { detail: 'Finish onboarding first' });
    }
    return respond(404, { detail: 'Not found' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const task = (id, title) => ({ id, title, is_personal: false });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stand-in assistant with the real backend (#57)', () => {
  it('links a task chip to the task’s id on the student’s real checklist', async () => {
    fakeBackend({ checklist: [task(42, 'Apply for a Social Insurance Number (SIN)')] });

    const { answer } = await askQuestion(SIN_QUESTION);

    expect(answer.sources).toEqual([
      { type: 'task', id: 42, label: 'Apply for a Social Insurance Number (SIN)' },
      { type: 'place', id: 'service-canada-halifax', label: 'Service Canada Centre' },
    ]);
  });

  it('leaves out a chip for a task that is not on the student’s checklist', async () => {
    fakeBackend({ checklist: [task(9, 'Activate your Dal U-Pass')] });

    const { answer } = await askQuestion('Do I need a bus pass?');

    expect(answer.sources).toEqual([{ type: 'task', id: 9, label: 'Activate your Dal U-Pass' }]);
  });

  it('never links a personal task, even one with a matching title', async () => {
    fakeBackend({
      checklist: [{ ...task(77, 'Apply for a Social Insurance Number (SIN)'), is_personal: true }],
    });

    const { answer } = await askQuestion(SIN_QUESTION);

    expect(answer.sources.filter((source) => source.type === 'task')).toEqual([]);
  });

  it('still answers, without task chips, when the checklist can’t be read yet', async () => {
    fakeBackend({ checklistStatus: 409 });

    const { answer } = await askQuestion(SIN_QUESTION);

    expect(answer.sources).toEqual([
      { type: 'place', id: 'service-canada-halifax', label: 'Service Canada Centre' },
    ]);
  });

  it('keeps each real signed-in student’s conversation separate', async () => {
    fakeBackend({ email: 'first@dal.ca' });
    await askQuestion(SIN_QUESTION);

    fakeBackend({ email: 'second@dal.ca' });

    expect((await getConversation()).messages).toEqual([]);
  });

  it('refuses with 401 when the backend says nobody is signed in', async () => {
    fakeBackend({ email: null });

    await expect(getConversation()).rejects.toMatchObject({ status: 401 });
  });
});
