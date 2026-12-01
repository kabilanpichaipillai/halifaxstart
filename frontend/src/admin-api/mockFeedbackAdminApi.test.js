import { afterEach, describe, expect, it } from 'vitest';
import { adminLogIn, logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { getFeedbackRanking, getTaskFeedbackDetail } from './mockFeedbackAdminApi';

async function signInAdmin() {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
}

afterEach(async () => {
  await logOut();
});

describe('mock feedback ranking API (#49, A6)', () => {
  it('refuses a student (403)', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });

    await expect(getFeedbackRanking()).rejects.toMatchObject({ status: 403 });
    await expect(getTaskFeedbackDetail(1)).rejects.toMatchObject({ status: 403 });
  });

  it('ranks the sample answers worst first, with few-response tasks apart', async () => {
    await signInAdmin();

    const ranking = await getFeedbackRanking();

    expect(ranking.min_responses).toBe(3);
    expect(ranking.ranked.map((r) => r.task.title)).toEqual([
      'Apply for a SIN',
      'Open a bank account',
      'Enrol in MSI health coverage',
    ]);
    expect(ranking.ranked[0]).toMatchObject({
      task: { id: 1, title: 'Apply for a SIN' },
      helpful: 1,
      not_helpful: 3,
      responses: 4,
      percent_helpful: 25,
      comment_count: 3,
    });
    expect(ranking.not_enough_data.map((r) => r.task.title)).toEqual(['Get a transit pass']);
  });

  it("gives one task's comments newest first, with nobody's name or email", async () => {
    await signInAdmin();

    const detail = await getTaskFeedbackDetail(1);

    expect(detail.task).toEqual({ id: 1, title: 'Apply for a SIN' });
    const dates = detail.comments.map((c) => c.updated_at);
    expect(dates).toEqual([...dates].sort().reverse());
    detail.comments.forEach((comment) => {
      expect(Object.keys(comment).sort()).toEqual(['comment', 'is_helpful', 'updated_at']);
    });
    expect(JSON.stringify(detail)).not.toMatch(/@/);
  });

  it('answers 404 for a task it does not know', async () => {
    await signInAdmin();

    await expect(getTaskFeedbackDetail(999)).rejects.toMatchObject({ status: 404 });
  });
});
