import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../api/ApiError';
import {
  getSummary,
  listUnanswered,
  resetMockAssistantAdmin,
  setAddressed,
  setDailyLimit,
} from './mockAssistantAdminApi';

// #52b (A7): the in-browser stand-in follows the same rules as the backend.
describe('mockAssistantAdminApi', () => {
  beforeEach(() => resetMockAssistantAdmin());

  it('starts with the default limit of 30 and a cost that follows the questions asked', async () => {
    const summary = await getSummary();

    expect(summary.daily_limit).toBe(30);
    expect(summary.estimated_cost_cad).toBe(Math.round(summary.today_asked) / 100);
  });

  it('lists open questions, the most asked first', async () => {
    const rows = await listUnanswered();

    expect(rows.length).toBeGreaterThan(1);
    const counts = rows.map((row) => row.occurrence_count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(rows.every((row) => !row.is_addressed)).toBe(true);
  });

  it('never says who asked', async () => {
    const [row] = await listUnanswered();

    expect(Object.keys(row).sort()).toEqual([
      'id',
      'is_addressed',
      'last_asked_at',
      'occurrence_count',
      'question_text',
      'student_type',
    ]);
  });

  it('hides addressed questions unless asked for, and can undo it', async () => {
    const [first] = await listUnanswered();

    const updated = await setAddressed(first.id, true);

    expect(updated.is_addressed).toBe(true);
    expect((await listUnanswered()).map((row) => row.id)).not.toContain(first.id);
    expect((await listUnanswered(true)).map((row) => row.id)).toContain(first.id);

    await setAddressed(first.id, false);
    expect((await listUnanswered()).map((row) => row.id)).toContain(first.id);
  });

  it('lowers the unanswered count for today when one is addressed', async () => {
    const before = (await getSummary()).today_unanswered;
    const [first] = await listUnanswered();

    await setAddressed(first.id, true);

    expect((await getSummary()).today_unanswered).toBe(before - 1);
  });

  it('refuses an unknown question with 404', async () => {
    const error = await setAddressed(999, true).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: 'Question not found' });
  });

  it('saves a new limit', async () => {
    await expect(setDailyLimit(12)).resolves.toEqual({ daily_limit: 12 });

    expect((await getSummary()).daily_limit).toBe(12);
  });

  it.each([0, -1, 1001, 2.5, '20', null])('refuses a limit of %j with 422', async (limit) => {
    const error = await setDailyLimit(limit).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
    expect((await getSummary()).daily_limit).toBe(30);
  });

  it.each([1, 1000])('accepts a limit of %i', async (limit) => {
    await expect(setDailyLimit(limit)).resolves.toEqual({ daily_limit: limit });
  });
});
