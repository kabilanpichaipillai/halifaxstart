import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantAdminApi } from '../admin-api/index.js';
import { resetMockAssistantAdmin } from '../admin-api/mockAssistantAdminApi';
import AdminAssistantPage from './AdminAssistantPage';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// #52b (A7): the admin Assistant monitor.
function renderPage() {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={['/admin/assistant']}>
      <AdminAssistantPage />
    </MemoryRouter>,
  );
}

const statCard = (label) => screen.getByText(label).closest('.admin-stat');
const questions = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent);

async function open() {
  renderPage();
  await screen.findByRole('table');
}

describe('Admin Assistant page (#52b, A7)', () => {
  beforeEach(() => resetMockAssistantAdmin());

  it('shows today at a glance', async () => {
    await open();

    expect(screen.getByRole('heading', { level: 1, name: 'Assistant' })).toBeVisible();
    expect(within(statCard('Asked today')).getByText('18')).toBeVisible();
    expect(within(statCard('Unanswered today')).getByText('2')).toBeVisible();
    expect(within(statCard('Estimated cost')).getByText('$0.18')).toBeVisible();
    expect(within(statCard('Daily limit')).getByText('30')).toBeVisible();
  });

  it('lists the unanswered questions, the most asked first, with how often and for whom', async () => {
    await open();

    expect(questions()[0]).toBe('How do I get a SIM card without a credit card?');
    const first = screen.getAllByRole('row')[1];
    expect(within(first).getByText('9')).toBeVisible();
    expect(within(first).getByText('International')).toBeVisible();
  });

  it('marks a question addressed: it leaves the list and today’s count drops', async () => {
    const user = userEvent.setup();
    await open();

    await user.click(
      screen.getByRole('button', {
        name: 'Mark addressed: How do I get a SIM card without a credit card?',
      }),
    );

    await vi.waitFor(() => {
      expect(questions()).not.toContain('How do I get a SIM card without a credit card?');
    });
    expect(within(statCard('Unanswered today')).getByText('1')).toBeVisible();
  });

  it('shows addressed questions on request and can undo', async () => {
    const user = userEvent.setup();
    await assistantAdminApi.setAddressed(3, true);
    await open();
    expect(questions()).not.toContain('Where do I renew my health card?');

    await user.click(screen.getByRole('checkbox', { name: 'Show addressed' }));

    expect(await screen.findByText('Where do I renew my health card?')).toBeVisible();
    expect(screen.getByText('Addressed')).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: 'Undo: Where do I renew my health card?' }),
    );

    await vi.waitFor(() => expect(screen.queryByText('Addressed')).not.toBeInTheDocument());
  });

  it('says so when every question is addressed', async () => {
    const user = userEvent.setup();
    const rows = await assistantAdminApi.listUnanswered();
    await Promise.all(rows.map((row) => assistantAdminApi.setAddressed(row.id, true)));
    renderPage();

    expect(await screen.findByText(/No unanswered questions/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Mark addressed/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Show addressed' }));
    expect(await screen.findAllByRole('button', { name: /Undo/ })).toHaveLength(rows.length);
  });

  it('saves a new daily limit and shows it straight away', async () => {
    const user = userEvent.setup();
    await open();

    const input = screen.getByLabelText('Daily question limit');
    await user.clear(input);
    await user.type(input, '12');
    await user.click(screen.getByRole('button', { name: 'Save limit' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Daily limit saved: 12');
    await vi.waitFor(() => {
      expect(within(statCard('Daily limit')).getByText('12')).toBeVisible();
    });
    expect((await assistantAdminApi.getSummary()).daily_limit).toBe(12);
  });

  it.each(['', '0', '1001', '2.5', 'many'])(
    'refuses a limit of %j and keeps the old one',
    async (text) => {
      const user = userEvent.setup();
      await open();

      const input = screen.getByLabelText('Daily question limit');
      await user.clear(input);
      if (text) await user.type(input, text);
      await user.click(screen.getByRole('button', { name: 'Save limit' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('whole number from 1 to 1000');
      expect((await assistantAdminApi.getSummary()).daily_limit).toBe(30);
    },
  );

  it('offers a retry when the page cannot load', async () => {
    const user = userEvent.setup();
    const failing = vi
      .spyOn(assistantAdminApi, 'getSummary')
      .mockRejectedValueOnce(new Error('down'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table')).toBeVisible();
    failing.mockRestore();
  });
});
