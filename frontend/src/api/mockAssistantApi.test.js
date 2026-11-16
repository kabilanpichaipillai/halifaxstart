import { describe, expect, it } from 'vitest';
import {
  askQuestion,
  FALLBACK_ANSWER,
  getConversation,
  MAX_QUESTION_LENGTH,
  startNewConversation,
} from './mockAssistantApi';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from './mockAuthApi';
import { MOCK_PLACES } from './mockPlaces';
import { MOCK_TASK_LIBRARY } from './mockTaskLibrary';

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

describe('mock assistant API (#57)', () => {
  it('starts with an empty conversation', async () => {
    await signIn();

    expect(await getConversation()).toMatchObject({ messages: [] });
  });

  it('returns the question and an answer, and keeps both in the conversation', async () => {
    await signIn();

    const { question, answer } = await askQuestion('Do I need a bus pass?');

    expect(question).toMatchObject({ role: 'student', text: 'Do I need a bus pass?', sources: [] });
    expect(answer).toMatchObject({ role: 'assistant' });
    expect((await getConversation()).messages).toEqual([question, answer]);
  });

  it('cites a task and a place that really exist for the SIN starter question', async () => {
    await signIn();

    const { answer } = await askQuestion('What do I need to bring for my SIN appointment?');

    const sin = MOCK_TASK_LIBRARY.find((task) => task.slug === 'sin');
    expect(answer.sources).toEqual([
      { type: 'task', id: sin.id, label: sin.title },
      {
        type: 'place',
        id: 'service-canada-halifax',
        label: MOCK_PLACES['service-canada-halifax'].name,
      },
    ]);
  });

  it('answers every starter question with at least one source', async () => {
    await signIn();

    for (const text of [
      'What do I need to bring for my SIN appointment?',
      'How do I activate my GIC?',
      'Do I need a bus pass?',
      'Where is the nearest Service Canada?',
    ]) {
      const { answer } = await askQuestion(text);
      expect(answer.sources.length).toBeGreaterThan(0);
    }
  });

  it('gives the no-verified-information fallback, without sources, for anything else', async () => {
    await signIn();

    const { answer } = await askQuestion('What is the best pizza in Halifax?');

    expect(answer).toMatchObject({ text: FALLBACK_ANSWER, sources: [] });
  });

  it('matches a starter question regardless of case and surrounding spaces', async () => {
    await signIn();

    const { answer } = await askQuestion('  do i need a BUS PASS?  ');

    expect(answer.text).not.toBe(FALLBACK_ANSWER);
  });

  it('starts a new conversation and keeps returning it, not the old one', async () => {
    await signIn();
    await askQuestion('Do I need a bus pass?');

    expect(await startNewConversation()).toMatchObject({ messages: [] });
    expect((await getConversation()).messages).toEqual([]);
  });

  it('keeps each student’s conversation separate', async () => {
    await signIn();
    await askQuestion('Do I need a bus pass?');
    await logOut();
    await signUp({ email: 'other@dal.ca', password: 'abcd1234' });

    expect((await getConversation()).messages).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['one character too long', 'a'.repeat(MAX_QUESTION_LENGTH + 1)],
  ])('refuses a question that is %s with 422', async (_, text) => {
    await signIn();

    await expect(askQuestion(text)).rejects.toMatchObject({ status: 422 });
  });

  it.each(['My SIN is 123456789', 'is 123 456 789 right?', '123-456-789'])(
    'refuses a question holding a SIN (%s) with 422 and keeps nothing',
    async (text) => {
      await signIn();

      await expect(askQuestion(text)).rejects.toMatchObject({
        status: 422,
        message: expect.stringMatching(/SIN/),
      });
      expect((await getConversation()).messages).toEqual([]);
    },
  );

  it('does not mistake a phone number for a SIN', async () => {
    await signIn();

    await expect(askQuestion('Is 902-494-2171 the right number?')).resolves.toHaveProperty(
      'answer',
    );
  });

  it('accepts a question exactly at the length limit', async () => {
    await signIn();

    await expect(askQuestion('a'.repeat(MAX_QUESTION_LENGTH))).resolves.toHaveProperty('answer');
  });

  it('refuses a signed-out caller with 401', async () => {
    await logOut();

    await expect(getConversation()).rejects.toMatchObject({ status: 401 });
  });
});
