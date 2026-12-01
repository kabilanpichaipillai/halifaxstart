import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetMockTasks } from '../admin-api/mockTasksAdminApi';
import AdminTaskFormPage from './AdminTaskFormPage';
import AdminTasksPage from './AdminTasksPage';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// #58/#121: the admin Tasks list.
function renderList() {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={['/admin/tasks']}>
      <Routes>
        <Route path="/admin/tasks" element={<AdminTasksPage />} />
        <Route path="/admin/tasks/new" element={<AdminTaskFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function statCard(label) {
  return screen.getByText(label).closest('.admin-stat');
}

describe('Admin Tasks list', () => {
  beforeEach(() => resetMockTasks());

  it('lists every task, turned off ones too, with their group and deadline', async () => {
    renderList();

    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    const sin = screen.getByRole('row', { name: /Apply for a SIN/ });
    expect(within(sin).getByText('Legal and immigration')).toBeInTheDocument();
    expect(within(sin).getByText('Do now')).toBeInTheDocument();
    expect(within(sin).getByText('14 days after arrival')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Old orientation checklist/ })).toBeInTheDocument();
    expect(screen.getByText('5 in the library')).toBeInTheDocument();
  });

  it('counts the tasks in the three cards', async () => {
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    expect(within(statCard('Total tasks')).getByText('5')).toBeInTheDocument();
    expect(within(statCard('Active tasks')).getByText('4 of 5')).toBeInTheDocument();
    expect(within(statCard('Not yet verified')).getByText('2')).toBeInTheDocument();
  });

  it('searches by title', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.type(screen.getByLabelText('Search tasks'), 'bank');

    expect(screen.getByRole('row', { name: /Open a bank account/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Apply for a SIN/ })).toBeNull();
  });

  // #180: pins the search and status filter before they move into src/admin/filters.js.
  it('searches by slug and by short description too, ignoring case', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.type(screen.getByLabelText('Search tasks'), 'enrol-in-msi');
    expect(screen.getByRole('row', { name: /Enrol in MSI/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Open a bank account/ })).toBeNull();

    await user.clear(screen.getByLabelText('Search tasks'));
    await user.type(screen.getByLabelText('Search tasks'), 'RENT AND TUITION');
    expect(screen.getByRole('row', { name: /Open a bank account/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Enrol in MSI/ })).toBeNull();
  });

  it('shows only the active tasks when asked', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.selectOptions(screen.getByLabelText('Status'), 'Active only');

    expect(screen.getByRole('row', { name: /Apply for a SIN/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Old orientation checklist/ })).toBeNull();
  });

  it('combines the search with the category and status filters', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.type(screen.getByLabelText('Search tasks'), 'a');
    await user.selectOptions(screen.getByLabelText('Category'), 'Health');
    expect(screen.getByRole('row', { name: /Enrol in MSI/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Open a bank account/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('Status'), 'Turned off only');
    expect(screen.getByText('No tasks match your search.')).toBeInTheDocument();
  });

  it('filters by category', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.selectOptions(screen.getByLabelText('Category'), 'Health');

    expect(screen.getByRole('row', { name: /Enrol in MSI/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Open a bank account/ })).toBeNull();
  });

  it('shows only the turned-off tasks when asked', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.selectOptions(screen.getByLabelText('Status'), 'Turned off only');

    expect(screen.getByRole('row', { name: /Old orientation checklist/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Apply for a SIN/ })).toBeNull();
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Tasks' });

    await user.type(screen.getByLabelText('Search tasks'), 'zzzz');

    expect(screen.getByText('No tasks match your search.')).toBeInTheDocument();
  });

  it('opens the add form', async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByRole('link', { name: 'Add task' }));

    expect(await screen.findByRole('heading', { name: 'Add task' })).toBeInTheDocument();
  });
});
