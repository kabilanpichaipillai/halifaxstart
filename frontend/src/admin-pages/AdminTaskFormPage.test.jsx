import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn } from '../api/mockAuthApi';
import { listTasks, resetMockTasks, updateTask } from '../admin-api/mockTasksAdminApi';
import AdminTaskFormPage from './AdminTaskFormPage';
import AdminTasksPage from './AdminTasksPage';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// #58/#121: add and edit a library task.
function renderAt(path) {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={[path]}>
      <Routes>
        <Route path="/admin/tasks" element={<AdminTasksPage />} />
        <Route path="/admin/tasks/new" element={<AdminTaskFormPage />} />
        <Route path="/admin/tasks/:id" element={<AdminTaskFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillBasics(user, title = 'Register for a library card') {
  await user.type(screen.getByLabelText('Title'), title);
  await user.type(screen.getByLabelText('Short description'), 'Borrow books for free');
  await user.selectOptions(screen.getByLabelText('Category'), 'Settling in');
  await user.selectOptions(screen.getByLabelText('Checklist group'), 'Do soon');
}

describe('Admin task form: add', () => {
  beforeEach(() => resetMockTasks());

  it('asks for what is missing', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');

    await user.click(await screen.findByRole('button', { name: 'Save' }));

    expect(screen.getByText('Enter a title.')).toBeInTheDocument();
    expect(screen.getByText('Enter a short description.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByText('Choose a group.')).toBeInTheDocument();
  });

  it('saves a task, makes its slug and goes back to the list', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    await user.click(screen.getByLabelText('Dalhousie University'));
    await user.click(screen.getByLabelText('Open a bank account'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const row = await screen.findByRole('row', { name: /Register for a library card/ });
    expect(row).toHaveTextContent('register-for-a-library-card');
    const saved = (await listTasks()).find((t) => t.slug === 'register-for-a-library-card');
    expect(saved).toMatchObject({
      is_active: true,
      last_verified_at: null,
      school_ids: [1],
      prerequisite_ids: [2],
    });
  });

  it('refuses a slug that is already used', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    await user.type(screen.getByLabelText('Slug (optional)'), 'apply-for-a-sin');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('That slug is already used')).toBeInTheDocument();
  });

  it('shows the days or the date field to match the deadline type', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });
    expect(screen.queryByLabelText('Days from arrival')).toBeNull();

    await user.selectOptions(screen.getByLabelText('Deadline'), 'Days from arrival');
    expect(screen.getByLabelText('Days from arrival')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Deadline'), 'A fixed date');
    expect(screen.queryByLabelText('Days from arrival')).toBeNull();
    expect(screen.getByLabelText('Deadline date')).toBeInTheDocument();
  });

  it('wants the days when the deadline is relative to arrival', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    await user.selectOptions(screen.getByLabelText('Deadline'), 'Days from arrival');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Enter the number of days from arrival.')).toBeInTheDocument();
  });

  it('keeps the deadline days it was given', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    await user.selectOptions(screen.getByLabelText('Deadline'), 'Days from arrival');
    await user.type(screen.getByLabelText('Days from arrival'), '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('row', { name: /Register for a library card/ });
    const saved = (await listTasks()).find((t) => t.title === 'Register for a library card');
    expect(saved).toMatchObject({ deadline_type: 'arrival_relative', deadline_days_offset: 30 });
  });

  it('checks the links and limits them to six', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    await user.click(screen.getByRole('button', { name: 'Add link' }));
    await user.type(screen.getByLabelText('Link 1 label'), 'Library');
    await user.type(screen.getByLabelText('Link 1 address'), 'not a web address');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/Each link needs a label and an address/)).toBeInTheDocument();

    for (let n = 2; n <= 6; n += 1) {
      await user.click(screen.getByRole('button', { name: 'Add link' }));
    }
    expect(screen.getByRole('button', { name: 'Add link' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Remove link 6' }));
    expect(screen.getByRole('button', { name: 'Add link' })).toBeEnabled();
  });

  it('allows at most fifteen documents', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/new');
    await screen.findByRole('heading', { name: 'Add task' });

    await fillBasics(user);
    const documents = Array.from({ length: 16 }, (_, n) => `Document ${n + 1}`).join('\n');
    await user.click(screen.getByLabelText(/Required documents/));
    await user.paste(documents);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('List at most 15 documents.')).toBeInTheDocument();
  });
});

describe('Admin task form: edit', () => {
  beforeEach(() => resetMockTasks());

  it('shows the saved task and its slug', async () => {
    renderAt('/admin/tasks/1');

    expect(await screen.findByRole('heading', { name: 'Apply for a SIN' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Apply for a SIN');
    expect(screen.getByText('apply-for-a-sin')).toBeInTheDocument();
    expect(screen.getByLabelText('Days from arrival')).toHaveValue(14);
    expect(screen.getByLabelText(/Required documents/)).toHaveValue('Passport\nStudy permit');
    expect(screen.getByLabelText('Link 1 label')).toHaveValue('Service Canada: SIN');
    expect(screen.queryByLabelText('Slug (optional)')).toBeNull();
  });

  it('saves changes and keeps the slug', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/2');
    await screen.findByRole('heading', { name: 'Open a bank account' });

    await user.clear(screen.getByLabelText('Title'));
    await user.type(screen.getByLabelText('Title'), 'Open a student bank account');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('row', { name: /Open a student bank account/ })).toHaveTextContent(
      'open-a-bank-account',
    );
  });

  it('does not clear the place the task points to', async () => {
    const user = userEvent.setup();
    await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
    const bank = (await listTasks()).find((t) => t.id === 2);
    const { listPlaces } = await import('../admin-api/mockPlacesAdminApi');
    const [place] = await listPlaces();
    await updateTask(2, { ...bank, place_id: place.id });
    renderAt('/admin/tasks/2');
    await screen.findByRole('heading', { name: 'Open a bank account' });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('heading', { name: 'Tasks' });
    expect((await listTasks()).find((t) => t.id === 2).place_id).toBe(place.id);
  });

  it('refuses a dependency loop and names it', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/2');
    await screen.findByRole('heading', { name: 'Open a bank account' });
    await user.click(screen.getByLabelText('Apply for a SIN'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Tasks' });

    // Back in the list: the SIN task now may not depend on the bank task.
    await user.click(screen.getByRole('row', { name: /Apply for a SIN/ }).querySelector('a'));
    await screen.findByRole('heading', { name: 'Apply for a SIN' });
    await user.click(screen.getByLabelText('Open a bank account'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Dependency loop: /)).toBeInTheDocument();
  });

  it('turns a task off and on', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/2');
    await screen.findByRole('heading', { name: 'Open a bank account' });

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText(/This task is turned off/)).toBeInTheDocument();
    expect((await listTasks()).find((t) => t.id === 2).is_active).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText(/This task is active/)).toBeInTheDocument();
  });

  it('marks a task as verified', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/2');
    await screen.findByRole('heading', { name: 'Open a bank account' });
    expect(screen.getByText(/Not verified yet/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark as verified' }));

    expect(await screen.findByText(/Last verified on/)).toBeInTheDocument();
  });

  it('says so when the task does not exist', async () => {
    renderAt('/admin/tasks/999');

    expect(await screen.findByText('Task not found.')).toBeInTheDocument();
  });
});
