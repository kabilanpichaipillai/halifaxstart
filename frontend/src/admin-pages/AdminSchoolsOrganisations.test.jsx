import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { organisationsAdminApi, schoolsAdminApi } from '../admin-api';
import { resetMockOrganisations } from '../admin-api/mockOrganisationsAdminApi';
import { resetMockSchools } from '../admin-api/mockSchoolsAdminApi';
import AdminOrganisationsPage from './AdminOrganisationsPage';
import AdminSchoolsPage from './AdminSchoolsPage';

/*
 * #180: pins the admin Schools and Organisations lists (A3), which had no tests of their own, before
 * their long components are split up.
 */
const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

function renderPage(Page) {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS}>
      <Page />
    </MemoryRouter>,
  );
}

function statCard(label) {
  return screen.getByText(label).closest('.admin-stat');
}

beforeEach(() => {
  resetMockSchools();
  resetMockOrganisations();
});

afterEach(() => vi.restoreAllMocks());

describe('Admin Schools list', () => {
  it('lists every school with its short name, city, website, transit pass and status', async () => {
    renderPage(AdminSchoolsPage);

    const dal = await screen.findByRole('row', { name: /Dalhousie University/ });
    expect(within(dal).getByText('DAL')).toBeInTheDocument();
    expect(within(dal).getByText('Halifax')).toBeInTheDocument();
    expect(within(dal).getByText('dal.ca')).toBeInTheDocument();
    expect(within(dal).getAllByText('No')).toHaveLength(1);
    expect(within(dal).getByText('Yes')).toHaveClass('admin-pill', 'admin-pill--dot', 'admin-pill--on');
    expect(within(dal).getByRole('link', { name: /Edit/ })).toHaveAttribute('href', '/admin/schools/dal');
    const other = screen.getByRole('row', { name: /^Other/ });
    expect(within(other).getByText('Unspecified')).toBeInTheDocument();
    expect(screen.getByText('5 configured')).toBeInTheDocument();
  });

  it('counts the schools in the three cards', async () => {
    renderPage(AdminSchoolsPage);
    await screen.findByRole('row', { name: /Dalhousie University/ });

    expect(within(statCard('Total schools')).getByText('5')).toBeInTheDocument();
    expect(within(statCard('Active schools')).getByText('5 of 5')).toBeInTheDocument();
    expect(within(statCard('Active schools')).getByText('100% active')).toBeInTheDocument();
    expect(within(statCard('Include a transit pass')).getByText('0 of 5')).toBeInTheDocument();
  });

  it('searches by name or short name, and says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderPage(AdminSchoolsPage);
    await screen.findByRole('row', { name: /Dalhousie University/ });

    await user.type(screen.getByLabelText('Search schools'), 'smu');
    expect(screen.getByRole('row', { name: /Saint Mary's University/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dalhousie University/ })).toBeNull();

    await user.clear(screen.getByLabelText('Search schools'));
    await user.type(screen.getByLabelText('Search schools'), 'zzzz');
    expect(screen.getByText('No schools match your search.')).toBeInTheDocument();
  });

  it('says so when the schools cannot be loaded', async () => {
    vi.spyOn(schoolsAdminApi, 'listSchools').mockRejectedValue(new Error('down'));
    renderPage(AdminSchoolsPage);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load schools.');
    expect(screen.queryByText('Total schools')).toBeNull();
  });
});

describe('Admin Organisations list', () => {
  it('lists every organisation with its school, type and verified badge', async () => {
    renderPage(AdminOrganisationsPage);

    const smu = await screen.findByRole('row', { name: /Saint Mary's Students' Association/ });
    expect(within(smu).getByText("Saint Mary's University")).toBeInTheDocument();
    expect(within(smu).getByText('No')).toHaveClass('admin-pill', 'admin-pill--dot', 'admin-pill--off');
    expect(within(smu).getByRole('link', { name: /Edit/ })).toHaveAttribute('href', '/admin/organisations/3');
    expect(screen.getByText('3 configured')).toBeInTheDocument();
  });

  it('counts the organisations in the three cards', async () => {
    renderPage(AdminOrganisationsPage);
    await screen.findByRole('row', { name: /Dalhousie Student Union/ });

    expect(within(statCard('Total organisations')).getByText('3')).toBeInTheDocument();
    expect(within(statCard('Verified organisations')).getByText('2 of 3')).toBeInTheDocument();
    expect(within(statCard('Verified organisations')).getByText('1 waiting for verification')).toBeInTheDocument();
    expect(within(statCard('Schools covered')).getByText('2')).toBeInTheDocument();
  });

  it('searches by name or school, and says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderPage(AdminOrganisationsPage);
    await screen.findByRole('row', { name: /Dalhousie Student Union/ });

    await user.type(screen.getByLabelText('Search organisations'), "saint mary's university");
    expect(screen.getByRole('row', { name: /Saint Mary's Students' Association/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dalhousie Student Union/ })).toBeNull();

    await user.clear(screen.getByLabelText('Search organisations'));
    await user.type(screen.getByLabelText('Search organisations'), 'zzzz');
    expect(screen.getByText('No organisations match your search.')).toBeInTheDocument();
  });

  it('says so when the organisations cannot be loaded', async () => {
    vi.spyOn(organisationsAdminApi, 'listOrganisations').mockRejectedValue(new Error('down'));
    renderPage(AdminOrganisationsPage);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load organisations.');
  });
});
