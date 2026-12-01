import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetMockEmergency } from '../admin-api/mockEmergencyAdminApi';
import AdminEmergencyFormPage from './AdminEmergencyFormPage';
import AdminEmergencyPage from './AdminEmergencyPage';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// A10, #118/#162: the admin Emergency contacts list.
function renderList() {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={['/admin/emergency']}>
      <Routes>
        <Route path="/admin/emergency" element={<AdminEmergencyPage />} />
        <Route path="/admin/emergency/new" element={<AdminEmergencyFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function statCard(label) {
  return screen.getByText(label).closest('.admin-stat');
}

describe('Admin Emergency contacts list', () => {
  beforeEach(() => resetMockEmergency());

  it('lists every number, turned off ones too, with section, audience and verified date', async () => {
    renderList();

    expect(await screen.findByRole('heading', { name: 'Emergency contacts' })).toBeInTheDocument();
    const nineOneOne = screen.getByRole('row', { name: /Emergency services/ });
    expect(within(nineOneOne).getByText('911')).toBeInTheDocument();
    expect(within(nineOneOne).getByText('Emergency')).toBeInTheDocument();
    expect(within(nineOneOne).getByText('Every student')).toBeInTheDocument();
    expect(within(nineOneOne).queryByText('Not yet')).toBeNull();
    expect(screen.getByRole('row', { name: /Old walk-in clinic/ })).toBeInTheDocument();
    expect(screen.getByText('7 numbers')).toBeInTheDocument();
  });

  it('shows a campus number as belonging to its school, not to every student', async () => {
    renderList();

    const security = await screen.findByRole('row', { name: /Dalhousie Security/ });
    expect(within(security).queryByText('Every student')).toBeNull();
    expect(within(security).getByText('Campus security')).toBeInTheDocument();
  });

  it('shows Not yet where a number has no verified date', async () => {
    renderList();

    const crisis = await screen.findByRole('row', { name: /crisis line/ });
    expect(within(crisis).getByText('Not yet')).toBeInTheDocument();
  });

  it('counts the numbers in the three cards', async () => {
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    expect(within(statCard('Total numbers')).getByText('7')).toBeInTheDocument();
    expect(within(statCard('Active numbers')).getByText('6 of 7')).toBeInTheDocument();
    // Active and never verified: the crisis line, police, Dal security.
    expect(within(statCard('Not yet verified')).getByText('3')).toBeInTheDocument();
  });

  it('searches by name or by phone number', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.type(screen.getByLabelText('Search numbers'), '811');
    expect(screen.getByRole('row', { name: /811 health line/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Emergency services/ })).toBeNull();

    await user.clear(screen.getByLabelText('Search numbers'));
    await user.type(screen.getByLabelText('Search numbers'), 'security');
    expect(screen.getByRole('row', { name: /Dalhousie Security/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /811 health line/ })).toBeNull();
  });

  // #180: pins the filter before it moves into src/admin/filters.js.
  it('searches by a phone number that is not in the name, ignoring case', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.type(screen.getByLabelText('Search numbers'), '494-2171');
    expect(screen.getByRole('row', { name: /Dal Student Health/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dalhousie Security/ })).toBeNull();

    await user.clear(screen.getByLabelText('Search numbers'));
    await user.type(screen.getByLabelText('Search numbers'), 'DALHOUSIE');
    expect(screen.getByRole('row', { name: /Dalhousie Security/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Emergency services/ })).toBeNull();
  });

  it('combines the search, section, audience and status filters', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.type(screen.getByLabelText('Search numbers'), 'health');
    await user.selectOptions(screen.getByLabelText('Section'), 'Health');
    await user.selectOptions(screen.getByLabelText('Shows to'), 'Dalhousie University');
    expect(screen.getByRole('row', { name: /Dal Student Health/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /811 health line/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('Status'), 'Turned off only');
    expect(screen.getByText('No numbers match your search.')).toBeInTheDocument();
  });

  it('filters by section', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.selectOptions(screen.getByLabelText('Section'), 'Health');

    expect(screen.getByRole('row', { name: /811 health line/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Dal Student Health/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dalhousie Security/ })).toBeNull();
  });

  it('filters by who it shows to', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.selectOptions(screen.getByLabelText('Shows to'), 'Every student');
    expect(screen.getByRole('row', { name: /Emergency services/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Dalhousie Security/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('Shows to'), 'Dalhousie University');
    expect(screen.getByRole('row', { name: /Dalhousie Security/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Emergency services/ })).toBeNull();
  });

  it('filters by active and turned off', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.selectOptions(screen.getByLabelText('Status'), 'Turned off only');
    expect(screen.getByRole('row', { name: /Old walk-in clinic/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Emergency services/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('Status'), 'Active only');
    expect(screen.queryByRole('row', { name: /Old walk-in clinic/ })).toBeNull();
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.type(screen.getByLabelText('Search numbers'), 'zzzz');

    expect(screen.getByText('No numbers match your search.')).toBeInTheDocument();
  });

  it('opens the add form from Add number', async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole('heading', { name: 'Emergency contacts' });

    await user.click(screen.getByRole('link', { name: /Add number/ }));

    expect(await screen.findByRole('heading', { name: 'Add number' })).toBeInTheDocument();
  });
});
