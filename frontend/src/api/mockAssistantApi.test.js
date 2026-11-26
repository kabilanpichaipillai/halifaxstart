import { describe, expect, it, vi } from 'vitest';
import {
  ADVICE_ANSWER,
  askQuestion,
  DAILY_QUESTION_LIMIT,
  FALLBACK_ANSWER,
  getConversation,
  MAX_QUESTION_LENGTH,
  startNewConversation,
} from './mockAssistantApi';
import { logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from './mockAuthApi';
import { saveOnboardingAnswers } from './mockOnboardingApi';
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

  // #189: the backend's general fallback (it names the student's own office when it knows it).
  it('says who can help when it has no verified information', () => {
    expect(FALLBACK_ANSWER).toBe(
      "I don't have verified information on that. Your school's international student office can help.",
    );
  });

  // #188: like the backend, advice questions get a fixed redirect without sources.
  it.each(['Should I apply for PR?', 'Can I appeal my visa refusal?'])(
    'redirects "%s" to official help',
    async (question) => {
      await signIn();

      const { answer } = await askQuestion(question);

      expect(answer).toMatchObject({ text: ADVICE_ANSWER, sources: [] });
      expect(ADVICE_ANSWER).toMatch(/IRCC/);
    },
  );

  it('still answers a factual question on the same subject', async () => {
    await signIn();

    const { answer } = await askQuestion('How do I file my taxes?');

    expect(answer.text).not.toBe(ADVICE_ANSWER);
  });

  // #191: like the backend, the bus pass answer follows the student's school.
  it('answers the bus pass question differently for Dal and SMU students', async () => {
    await signIn();
    await saveOnboardingAnswers({ school_id: 'DAL' }, 'program');
    const dal = (await askQuestion('Do I need a bus pass?')).answer;
    await saveOnboardingAnswers({ school_id: 'SMU' }, 'program');
    const smu = (await askQuestion('Do I need a bus pass?')).answer;

    expect(dal.text).toMatch(/included in your student fees/);
    expect(smu.text).not.toBe(dal.text);
    expect(smu.sources.length).toBeGreaterThan(0);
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

// #52 (task #115): like the backend, 30 questions per student per Halifax day.
describe('mock assistant daily limit (#52)', () => {
  // 1 Nov 2026 onwards Halifax is UTC-4, so its midnight is 04:00 UTC.
  const HALIFAX_LATE_EVENING = new Date('2026-11-26T03:30:00Z'); // 25 Nov, 23:30 in Halifax
  const HALIFAX_MIDNIGHT = new Date('2026-11-26T04:00:00Z'); // 26 Nov, 00:00 in Halifax

  async function askTimes(count) {
    for (let i = 0; i < count; i += 1) await askQuestion(`Question ${i + 1}`);
  }

  function at(moment) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(moment);
  }

  it('is 30 questions a day', () => {
    expect(DAILY_QUESTION_LIMIT).toBe(30);
  });

  it('answers the 30th question and refuses the 31st with 429, saving nothing', async () => {
    await signIn();
    await askTimes(DAILY_QUESTION_LIMIT - 1);

    await expect(askQuestion('The 30th')).resolves.toHaveProperty('answer');
    await expect(askQuestion('The 31st')).rejects.toMatchObject({ status: 429 });
    const texts = (await getConversation()).messages.map((message) => message.text);
    expect(texts).toContain('The 30th');
    expect(texts).not.toContain('The 31st');
  });

  it('does not count refused questions', async () => {
    await signIn();
    await expect(askQuestion('   ')).rejects.toMatchObject({ status: 422 });
    await expect(askQuestion('My SIN is 123 456 789')).rejects.toMatchObject({ status: 422 });

    await askTimes(DAILY_QUESTION_LIMIT);

    await expect(askQuestion('One more')).rejects.toMatchObject({ status: 429 });
  });

  it('keeps counting after New conversation', async () => {
    await signIn();
    await askTimes(DAILY_QUESTION_LIMIT);

    await startNewConversation();

    await expect(askQuestion('One more')).rejects.toMatchObject({ status: 429 });
  });

  it('counts each student separately', async () => {
    await signIn();
    await askTimes(DAILY_QUESTION_LIMIT);
    await logOut();
    await signUp({ email: 'other@dal.ca', password: 'abcd1234' });

    await expect(askQuestion('My first question')).resolves.toHaveProperty('answer');
  });

  it('starts again at midnight in Halifax, not UTC', async () => {
    at(new Date('2026-11-25T23:30:00Z')); // already 26 Nov in UTC, still 25 Nov in Halifax
    await signIn();
    await askTimes(DAILY_QUESTION_LIMIT);

    at(HALIFAX_LATE_EVENING);
    await expect(askQuestion('Still 25 Nov')).rejects.toMatchObject({ status: 429 });

    at(HALIFAX_MIDNIGHT);
    await expect(askQuestion('A new day')).resolves.toHaveProperty('answer');
  });
});
