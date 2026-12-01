import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { feedbackAdminApi } from '../admin-api';
import { adminLogIn } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

async function signInAdmin() {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
}

const table = (name) => screen.getByRole('table', { name });
const bodyRows = (name) => within(table(name)).getAllByRole('row').slice(1);
const cells = (rowElement) => within(rowElement).getAllByRole('cell').map((c) => c.textContent);

async function openRanking() {
  renderApp('/admin/feedback');
  await screen.findByRole('table', { name: 'Ranking' });
}

async function openSinComments() {
  renderApp('/admin/feedback/1');
  return screen.findByRole('heading', { level: 1, name: 'Apply for a SIN' });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Admin feedback ranking (#49, A6)', () => {
  beforeEach(signInAdmin);

  it('is in the admin menu', async () => {
    const user = userEvent.setup();
    renderApp('/admin/schools');

    await user.click(await screen.findByRole('link', { name: 'Feedback' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Feedback' })).toBeVisible();
  });

  it('shows task · thumbs up · thumbs down · % helpful · comments, worst first', async () => {
    await openRanking();

    const headers = within(table('Ranking'))
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Task', 'Thumbs up', 'Thumbs down', '% helpful', 'Comments']);
    expect(bodyRows('Ranking').map((r) => cells(r)[0])).toEqual([
      'Apply for a SIN',
      'Open a bank account',
      'Enrol in MSI health coverage',
    ]);
    expect(cells(bodyRows('Ranking')[0])).toEqual(['Apply for a SIN', '1', '3', '25%', '3']);
  });

  it('lists tasks with under 3 responses apart, as "Not enough data yet"', async () => {
    await openRanking();

    expect(screen.getByRole('heading', { level: 2, name: 'Not enough data yet' })).toBeVisible();
    expect(bodyRows('Not enough data yet').map((r) => cells(r)[0])).toEqual([
      'Get a transit pass',
    ]);
    expect(cells(bodyRows('Not enough data yet')[0])).toEqual([
      'Get a transit pass',
      '0',
      '1',
      '0%',
      '0',
    ]);
  });

  it('opens a task with all its comments, newest first and anonymous', async () => {
    const user = userEvent.setup();
    await openRanking();

    await user.click(within(table('Ranking')).getByRole('link', { name: 'Apply for a SIN' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Apply for a SIN' })).toBeVisible();
    const comments = within(screen.getByRole('list', { name: 'Comments' })).getAllByRole(
      'listitem',
    );
    expect(comments.map((c) => within(c).getByText(/./, { selector: 'p' }).textContent)).toEqual([
      'The office moved to Barrington Street.',
      'Hours were right, thanks.',
      'Took me three visits, the list of documents is incomplete.',
    ]);
    expect(within(comments[0]).getByText('Not helpful')).toBeVisible();
    expect(within(comments[1]).getByText('Helpful')).toBeVisible();
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it('shows the totals on the task page', async () => {
    await openSinComments();

    expect(screen.getByText('25% helpful')).toBeVisible();
    expect(screen.getByText('1 thumbs up · 3 thumbs down · 4 responses')).toBeVisible();
  });

  it('"Open in editor" goes to the right task', async () => {
    const user = userEvent.setup();
    await openSinComments();

    const editor = screen.getByRole('link', { name: 'Open in editor' });
    expect(editor).toHaveAttribute('href', '/admin/tasks/1');
    await user.click(editor);

    expect(await screen.findByRole('heading', { level: 1, name: 'Apply for a SIN' })).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Comments' })).toBeNull();
  });

  it('says so when a task has no comments yet', async () => {
    renderApp('/admin/feedback/4');

    expect(await screen.findByRole('heading', { level: 1, name: 'Get a transit pass' })).toBeVisible();
    expect(screen.getByText('No comments yet.')).toBeVisible();
  });

  it('goes back to the ranking from a task', async () => {
    const user = userEvent.setup();
    await openSinComments();

    await user.click(screen.getByRole('link', { name: 'All feedback' }));

    expect(await screen.findByRole('table', { name: 'Ranking' })).toBeVisible();
  });

  it('offers Retry when the ranking cannot load', async () => {
    const user = userEvent.setup();
    vi.spyOn(feedbackAdminApi, 'getFeedbackRanking').mockRejectedValueOnce(new TypeError('offline'));
    renderApp('/admin/feedback');

    expect(await screen.findByText('Could not load feedback.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table', { name: 'Ranking' })).toBeVisible();
  });

  it('says so for a task that does not exist', async () => {
    renderApp('/admin/feedback/999');

    expect(await screen.findByText('This task has no feedback page.')).toBeVisible();
  });
});

// #180: the other states of one task's feedback page, pinned before it is split up.
describe('Admin feedback task page, other states', () => {
  beforeEach(signInAdmin);

  const detail = (over) => ({
    task: { id: 7, title: 'Open a bank account' },
    percent_helpful: null,
    helpful: 0,
    not_helpful: 0,
    responses: 0,
    comments: [],
    ...over,
  });

  it('says "No responses yet" before anyone answers', async () => {
    vi.spyOn(feedbackAdminApi, 'getTaskFeedbackDetail').mockResolvedValueOnce(detail({}));
    renderApp('/admin/feedback/7');
    expect(await screen.findByText('No responses yet')).toBeVisible();
    expect(screen.getByText('0 thumbs up · 0 thumbs down · 0 responses')).toBeVisible();
  });

  it('counts one response in the singular', async () => {
    vi.spyOn(feedbackAdminApi, 'getTaskFeedbackDetail').mockResolvedValueOnce(
      detail({ percent_helpful: 1, helpful: 1, responses: 1 }),
    );
    renderApp('/admin/feedback/7');
    expect(await screen.findByText('1 thumbs up · 0 thumbs down · 1 response')).toBeVisible();
  });

  it('offers Retry, with the way back, when the page cannot load', async () => {
    const user = userEvent.setup();
    vi.spyOn(feedbackAdminApi, 'getTaskFeedbackDetail').mockRejectedValueOnce(new TypeError('offline'));
    renderApp('/admin/feedback/1');

    expect(await screen.findByText("Could not load this task's feedback.")).toBeVisible();
    expect(screen.getByRole('link', { name: 'All feedback' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Apply for a SIN' })).toBeVisible();
  });
});
