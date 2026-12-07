import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn } from '../api/mockAuthApi';
import { handleReport, listReports, resetMockReports } from './mockReportsAdminApi';

const ADMIN_EMAIL = 'admin@dal.ca';

describe('mock report queue (#112, A5)', () => {
  beforeEach(async () => {
    resetMockReports();
    await adminLogIn({ email: ADMIN_EMAIL, password: 'Admin-demo-pass1!', rememberMe: false });
  });

  it('starts with open reports only, newest first, without naming who reported', async () => {
    const open = await listReports('open');

    expect(open.length).toBeGreaterThan(1);
    expect(open.every((report) => report.status === 'open')).toBe(true);
    const created = open.map((report) => report.created_at);
    expect(created).toEqual([...created].sort().reverse());
    expect(open.every((report) => !('user_id' in report) && !('reporter' in report))).toBe(true);
    expect(await listReports('resolved')).toEqual([]);
  });

  it.each([
    ['resolve', 'resolved', 'resolved'],
    ['dismiss', 'dismissed', 'dismissed'],
    ['hide', 'resolved', 'hidden'],
  ])('%s files the report under %s with who and when', async (action, tab, actionTaken) => {
    const [report] = await listReports('open');

    const handled = await handleReport(report.id, action);

    expect(handled).toMatchObject({
      id: report.id,
      status: tab,
      action_taken: actionTaken,
      handled_by_email: ADMIN_EMAIL,
    });
    expect(handled.resolved_at).toEqual(expect.any(String));
    expect((await listReports('open')).map((item) => item.id)).not.toContain(report.id);
    expect((await listReports(tab)).map((item) => item.id)).toContain(report.id);
  });

  it('refuses to handle a report twice (409) or one that does not exist (404)', async () => {
    const [report] = await listReports('open');
    await handleReport(report.id, 'resolve');

    await expect(handleReport(report.id, 'dismiss')).rejects.toMatchObject({ status: 409 });
    await expect(handleReport(9999, 'resolve')).rejects.toMatchObject({ status: 404 });
  });

  it('refuses an unknown action or tab (422)', async () => {
    const [report] = await listReports('open');

    await expect(handleReport(report.id, 'delete')).rejects.toMatchObject({ status: 422 });
    await expect(listReports('archived')).rejects.toMatchObject({ status: 422 });
  });
});
