import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportsAdminApi } from '../admin-api/index.js';
import { adminLogIn } from '../api/mockAuthApi';
import { resetMockReports } from '../admin-api/mockReportsAdminApi';
import { renderApp } from '../test/renderApp';

// #112 (A5): the admin report queue, through the whole app (mock API).
const ADMIN_EMAIL = 'admin@dal.ca';
const tab = (name) => screen.getByRole('tab', { name });
// Task titles hold brackets, so match them as plain text.
const named = (title) => new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const row = (title) => screen.getByRole('row', { name: named(title) });
const queryRow = (title) => screen.queryByRole('row', { name: named(title) });

async function openQueue() {
  await adminLogIn({ email: ADMIN_EMAIL, password: 'Admin-demo-pass1!', rememberMe: false });
  renderApp('/admin/reports');
  await screen.findByRole('heading', { level: 1, name: 'Report queue' });
  await screen.findByRole('table');
}

beforeEach(() => resetMockReports());

describe('Admin report queue (#112, A5)', () => {
  it('is in the admin menu', async () => {
    await openQueue();

    const menu = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(menu).getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/admin/reports',
    );
  });

  it('opens on the Open tab with each report: item, reason, comment and age', async () => {
    await openQueue();

    expect(tab('Open')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Resolved')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Dismissed')).toHaveAttribute('aria-selected', 'false');
    const sin = row('Get a Social Insurance Number (SIN)');
    expect(within(sin).getByText('Wrong information')).toBeVisible();
    expect(within(sin).getByText('The office moved to Barrington Street')).toBeVisible();
    expect(within(sin).getByText('2 days ago')).toBeVisible();
    expect(within(sin).getByRole('link', { name: 'Open in editor' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/admin\/tasks\/\d+$/),
    );
  });

  it('Resolve moves the report to Resolved, with who and when', async () => {
    const user = userEvent.setup();
    await openQueue();

    const sin = row('Get a Social Insurance Number (SIN)');
    await user.click(within(sin).getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByText('Report resolved.')).toBeVisible();
    expect(queryRow('Get a Social Insurance Number (SIN)')).toBeNull();
    await user.click(tab('Resolved'));
    const resolved = await screen.findByRole('row', {
      name: named('Get a Social Insurance Number (SIN)'),
    });
    expect(within(resolved).getByText(ADMIN_EMAIL)).toBeVisible();
    expect(within(resolved).getByText('Resolved')).toBeVisible();
    expect(within(resolved).queryByRole('button', { name: 'Resolve' })).toBeNull();
  });

  it('Dismiss moves the report to Dismissed', async () => {
    const user = userEvent.setup();
    await openQueue();

    const phone = row('Get a Canadian phone plan');
    await user.click(within(phone).getByRole('button', { name: 'Dismiss' }));

    expect(await screen.findByText('Report dismissed.')).toBeVisible();
    await user.click(tab('Dismissed'));
    expect(await screen.findByRole('row', { name: /Get a Canadian phone plan/ })).toBeVisible();
  });

  it('Hide item takes the task away from students and files the report as Hidden', async () => {
    const user = userEvent.setup();
    const handle = vi.spyOn(reportsAdminApi, 'handleReport');
    await openQueue();

    const tenant = row('Know your rights as a tenant');
    await user.click(within(tenant).getByRole('button', { name: 'Hide item' }));

    expect(
      await screen.findByText('Item hidden: students no longer see this task.'),
    ).toBeVisible();
    expect(handle).toHaveBeenCalledWith(expect.any(Number), 'hide');
    await user.click(tab('Resolved'));
    const hidden = await screen.findByRole('row', { name: named('Know your rights as a tenant') });
    expect(within(hidden).getByText('Hidden')).toBeVisible();
  });

  it('says so when another admin already handled the report, and reloads the tab', async () => {
    const user = userEvent.setup();
    await openQueue();
    const [first] = await reportsAdminApi.listReports('open');
    await reportsAdminApi.handleReport(first.id, 'dismiss');

    await user.click(within(row(first.task.title)).getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByText('Someone already handled this report.')).toBeVisible();
    await waitFor(() => expect(queryRow(first.task.title)).toBeNull());
  });

  it('shows an empty tab', async () => {
    const user = userEvent.setup();
    await openQueue();

    await user.click(tab('Dismissed'));

    expect(await screen.findByText('No dismissed reports.')).toBeVisible();
  });

  it('says so when the queue cannot load', async () => {
    vi.spyOn(reportsAdminApi, 'listReports').mockRejectedValue(new TypeError('Failed to fetch'));
    await adminLogIn({ email: ADMIN_EMAIL, password: 'Admin-demo-pass1!', rememberMe: false });
    renderApp('/admin/reports');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the reports.');
  });
});
