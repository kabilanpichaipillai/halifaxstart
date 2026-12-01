import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emergencyAdminApi, organisationsAdminApi, schoolsAdminApi, tasksAdminApi } from '../admin-api/index.js';
import { adminLogIn } from '../api/mockAuthApi';
import { listOrganisations, resetMockOrganisations } from '../admin-api/mockOrganisationsAdminApi';
import { listSchools, resetMockSchools } from '../admin-api/mockSchoolsAdminApi';
import { listTasks, resetMockTasks } from '../admin-api/mockTasksAdminApi';
import AdminConsulateFormPage from './AdminConsulateFormPage';
import AdminEmergencyFormPage from './AdminEmergencyFormPage';
import AdminOrganisationFormPage from './AdminOrganisationFormPage';
import AdminPlaceFormPage from './AdminPlaceFormPage';
import AdminSchoolFormPage from './AdminSchoolFormPage';
import AdminTaskFormPage from './AdminTaskFormPage';

/*
 * #179: pins what the admin form pages share before their copied state, loading and markup move
 * into src/admin. Organisation and school forms had no tests of their own.
 */
const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };
const ROUTES = [
  ['/admin/schools/new', AdminSchoolFormPage],
  ['/admin/schools/:shortName', AdminSchoolFormPage],
  ['/admin/organisations/new', AdminOrganisationFormPage],
  ['/admin/organisations/:id', AdminOrganisationFormPage],
  ['/admin/tasks/new', AdminTaskFormPage],
  ['/admin/tasks/:id', AdminTaskFormPage],
  ['/admin/emergency/new', AdminEmergencyFormPage],
  ['/admin/consulates/new', AdminConsulateFormPage],
  ['/admin/places/new', AdminPlaceFormPage],
];

function renderAt(path) {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={[path]}>
      <Routes>
        {ROUTES.map(([route, Page]) => (
          <Route key={route} path={route} element={<Page />} />
        ))}
        <Route path="/admin/schools" element={<h1>School list</h1>} />
        <Route path="/admin/organisations" element={<h1>Organisation list</h1>} />
        <Route path="/admin/tasks" element={<h1>Task list</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  resetMockSchools();
  resetMockOrganisations();
  resetMockTasks();
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
});

afterEach(() => vi.restoreAllMocks());

describe('admin forms: Cancel', () => {
  it.each([
    ['/admin/schools/new', '/admin/schools'],
    ['/admin/organisations/new', '/admin/organisations'],
    ['/admin/tasks/new', '/admin/tasks'],
    ['/admin/emergency/new', '/admin/emergency'],
    ['/admin/consulates/new', '/admin/consulates'],
    ['/admin/places/new', '/admin/places'],
  ])('%s cancels back to %s', async (path, list) => {
    renderAt(path);

    expect(await screen.findByRole('link', { name: 'Cancel' })).toHaveAttribute('href', list);
  });
});

describe('admin forms: loading fails', () => {
  it.each([
    ['/admin/organisations/new', organisationsAdminApi, 'listOrganisations', 'Could not load the organisation.', true],
    ['/admin/tasks/new', tasksAdminApi, 'listTasks', 'Could not load the task.', false],
    ['/admin/emergency/new', emergencyAdminApi, 'listContacts', 'Could not load the number.', false],
  ])('%s says so when the data cannot be loaded', async (path, api, method, message, viaSchools) => {
    vi.spyOn(viaSchools ? schoolsAdminApi : api, viaSchools ? 'listSchools' : method).mockRejectedValue(
      new Error('down'),
    );
    renderAt(path);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});

describe('admin school form', () => {
  it('asks for what is missing and checks the website', async () => {
    const user = userEvent.setup();
    renderAt('/admin/schools/new');

    await user.type(await screen.findByLabelText('Website'), 'http://x.ca');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a short name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a city.')).toBeInTheDocument();
    expect(screen.getByText('Website must start with https://')).toBeInTheDocument();
  });

  it('adds a school and goes back to the list', async () => {
    const user = userEvent.setup();
    renderAt('/admin/schools/new');

    await user.type(await screen.findByLabelText('Name'), 'Atlantic School of Theology');
    await user.type(screen.getByLabelText('Short name'), 'AST');
    await user.type(screen.getByLabelText('City'), 'Halifax');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('heading', { name: 'School list' })).toBeInTheDocument();
    expect((await listSchools()).map((s) => s.short_name)).toContain('AST');
  });

  it('opens a school by its short name, in any case, and saves a change', async () => {
    const user = userEvent.setup();
    renderAt('/admin/schools/dal');

    expect(await screen.findByRole('heading', { name: 'Dalhousie University' })).toBeInTheDocument();
    expect(screen.getByLabelText('Short name')).toHaveValue('DAL');
    await user.click(screen.getByLabelText('Includes a transit pass'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('heading', { name: 'School list' });
    expect((await listSchools()).find((s) => s.short_name === 'DAL').includes_transit_pass).toBe(true);
  });

  it('says so when the school does not exist', async () => {
    renderAt('/admin/schools/NOPE');

    expect(await screen.findByText('School not found.')).toBeInTheDocument();
  });
});

describe('admin organisation form', () => {
  it('asks for what is missing', async () => {
    const user = userEvent.setup();
    renderAt('/admin/organisations/new');

    await user.click(await screen.findByRole('button', { name: 'Save' }));

    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Choose a school.')).toBeInTheDocument();
    expect(screen.getByText('Choose a type.')).toBeInTheDocument();
  });

  it('opens an organisation, saves a change and goes back to the list', async () => {
    const user = userEvent.setup();
    renderAt('/admin/organisations/3');

    expect(await screen.findByRole('heading', { name: "Saint Mary's Students' Association" })).toBeInTheDocument();
    expect(screen.getByLabelText('Verified (only admins can change this)')).not.toBeChecked();
    await user.click(screen.getByLabelText('Verified (only admins can change this)'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('heading', { name: 'Organisation list' });
    expect((await listOrganisations()).find((o) => o.id === 3).is_verified).toBe(true);
  });

  it('says so when the organisation does not exist', async () => {
    renderAt('/admin/organisations/999');

    expect(await screen.findByText('Organisation not found.')).toBeInTheDocument();
  });
});

describe('admin task form: schools', () => {
  it('saves the schools ticked, and none means every school', async () => {
    const user = userEvent.setup();
    renderAt('/admin/tasks/1');
    await screen.findByRole('heading', { name: 'Apply for a SIN' });
    const before = (await listTasks()).find((t) => t.id === 1).school_ids;

    expect(screen.getByText(/Leave all unticked to show the task to every school/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: "Saint Mary's University" }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('heading', { name: 'Task list' });
    const after = (await listTasks()).find((t) => t.id === 1).school_ids;
    expect(after).toEqual(before.includes(2) ? before.filter((id) => id !== 2) : [...before, 2]);
  });
});
