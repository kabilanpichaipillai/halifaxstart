import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placesAdminApi } from '../admin-api/index.js';
import { adminLogIn, logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

const field = (name) => screen.getByLabelText(name);
const row = (name) => screen.getByRole('row', { name: new RegExp(`^${name}`) });
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((item) => within(item).getAllByRole('cell')[0].textContent);

async function signInAdmin() {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
}

async function openList() {
  renderApp('/admin/places');
  await screen.findByRole('table');
}

async function openPlace(name) {
  const place = (await placesAdminApi.listPlaces()).find((item) => item.name === name);
  renderApp(`/admin/places/${place.id}`);
  await screen.findByRole('heading', { level: 1, name });
  return place;
}

async function fill(user, name, value) {
  await user.clear(field(name));
  if (value) await user.type(field(name), value);
}

async function fillClinic(user) {
  await fill(user, 'Name', 'Halifax Test Clinic');
  await user.selectOptions(field('Type'), 'Clinic');
  await fill(user, 'Address', '1 Test Street, Halifax, NS B3J 1A1');
  await fill(user, 'Phone', '902-555-0100');
  await fill(user, 'Website', 'https://example.org/clinic');
}

describe('Admin places list (#56, A2)', () => {
  beforeEach(signInAdmin);

  it('is in the admin menu and lists the places by name', async () => {
    const user = userEvent.setup();
    renderApp('/admin/schools');
    await user.click(await screen.findByRole('link', { name: 'Places' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Places' })).toBeVisible();
    await screen.findByRole('table');
    expect(names()).toEqual(['Access Nova Scotia', 'Service Canada Centre']);
    expect(within(row('Access Nova Scotia')).getByText('Never')).toBeVisible();
  });

  it('searches by name and address', async () => {
    const user = userEvent.setup();
    await openList();

    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'dartmouth');

    expect(names()).toEqual(['Access Nova Scotia']);
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    await openList();

    await user.type(screen.getByRole('searchbox', { name: 'Search places' }), 'zzz');

    expect(screen.getByText('No places match your search.')).toBeVisible();
  });

  it('filters by type and by whether it is turned off', async () => {
    const user = userEvent.setup();
    const [first] = await placesAdminApi.listPlaces();
    await placesAdminApi.setPlaceActive(first.id, false);
    await openList();

    await user.selectOptions(field('Type'), 'Access Nova Scotia');
    expect(names()).toEqual(['Access Nova Scotia']);

    await user.selectOptions(field('Type'), 'All types');
    await user.selectOptions(field('Show'), 'Turned off');
    expect(names()).toEqual([first.name]);
  });

  it('offers Retry when the list does not load', async () => {
    const user = userEvent.setup();
    vi.spyOn(placesAdminApi, 'listPlaces').mockRejectedValueOnce(new Error('down'));
    renderApp('/admin/places');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load places.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table')).toBeVisible();
  });
});

describe('Admin places access (#56, A2)', () => {
  it('shows Not allowed to a student', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/admin/places');

    expect(await screen.findByRole('heading', { name: /don.t have access/i })).toBeVisible();
  });

  it('sends a signed-out visitor to the admin sign-in', async () => {
    renderApp('/admin/places/new');

    await waitFor(() => expect(screen.queryByText('Add place')).toBeNull());
    expect(await screen.findByLabelText(/password/i)).toBeVisible();
  });
});

describe('Add a place (#56, A2)', () => {
  beforeEach(signInAdmin);

  it('adds it to the list', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(screen.getByRole('link', { name: 'Add place' }));
    await fillClinic(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Halifax Test Clinic saved.')).toBeVisible();
    expect(await screen.findByRole('row', { name: /^Halifax Test Clinic/ })).toBeVisible();
  });

  it('explains every missing detail and saves nothing', async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(placesAdminApi, 'createPlace');
    renderApp('/admin/places/new');
    await user.click(await screen.findByRole('button', { name: 'Save' }));

    // Name, type and address; everything else is optional.
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    expect(create).not.toHaveBeenCalled();
  });

  it('sets the opening hours for each day, closed by default', async () => {
    const user = userEvent.setup();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    expect(screen.getAllByText('Closed')).toHaveLength(7);

    await fillClinic(user);
    await user.click(screen.getByRole('button', { name: 'Add hours for Monday' }));
    fireEvent.change(field('Monday period 1 opens'), { target: { value: '09:00' } });
    fireEvent.change(field('Monday period 1 closes'), { target: { value: '17:00' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');

    const saved = (await placesAdminApi.listPlaces()).find((p) => p.name === 'Halifax Test Clinic');
    expect(saved.operating_hours.mon).toEqual([{ opens: '09:00', closes: '17:00' }]);
    expect(saved.operating_hours.tue).toEqual([]);
  });

  it('refuses hours that close before they open', async () => {
    const user = userEvent.setup();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    await fillClinic(user);
    await user.click(screen.getByRole('button', { name: 'Add hours for Monday' }));
    fireEvent.change(field('Monday period 1 opens'), { target: { value: '17:00' } });
    fireEvent.change(field('Monday period 1 closes'), { target: { value: '09:00' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Monday/);
  });

  it('copies Monday to the other weekdays', async () => {
    const user = userEvent.setup();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    await user.click(screen.getByRole('button', { name: 'Add hours for Monday' }));
    fireEvent.change(field('Monday period 1 opens'), { target: { value: '08:30' } });
    fireEvent.change(field('Monday period 1 closes'), { target: { value: '16:00' } });

    await user.click(screen.getByRole('button', { name: 'Copy Monday to Tuesday to Friday' }));

    expect(field('Friday period 1 opens')).toHaveValue('08:30');
    expect(screen.getAllByText('Closed')).toHaveLength(2);
  });

  it('adds and removes holiday closures', async () => {
    const user = userEvent.setup();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    await fillClinic(user);

    await user.click(screen.getByRole('button', { name: 'Add holiday' }));
    fireEvent.change(field('Holiday 1 date'), { target: { value: '2026-12-25' } });
    await user.type(field('Holiday 1 name'), 'Christmas Day');
    await user.click(screen.getByRole('button', { name: 'Add holiday' }));
    await user.click(screen.getByRole('button', { name: 'Remove holiday 2' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');

    const saved = (await placesAdminApi.listPlaces()).find((p) => p.name === 'Halifax Test Clinic');
    expect(saved.holiday_closures).toEqual([{ date: '2026-12-25', name: 'Christmas Day' }]);
  });

  it('assigns schools, and none means every school', async () => {
    const user = userEvent.setup();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    await fillClinic(user);

    expect(screen.getByText(/Leave all unticked to show the place to every school/)).toBeVisible();
    const schools = within(screen.getByRole('group', { name: 'Schools' }));
    await user.click(schools.getAllByRole('checkbox')[0]);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');

    const saved = (await placesAdminApi.listPlaces()).find((p) => p.name === 'Halifax Test Clinic');
    expect(saved.school_ids).toHaveLength(1);
  });

  it('says so when the name and address are already listed, keeping what was typed', async () => {
    const user = userEvent.setup();
    const [first] = await placesAdminApi.listPlaces();
    renderApp('/admin/places/new');
    await screen.findByRole('button', { name: 'Save' });
    await fillClinic(user);
    await fill(user, 'Name', first.name);
    await fill(user, 'Address', first.address);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A place with that name and address already exists',
    );
    expect(field('Phone')).toHaveValue('902-555-0100');
  });
});

describe('Edit a place (#56, A2)', () => {
  beforeEach(signInAdmin);

  it('opens with the saved details', async () => {
    await openPlace('Access Nova Scotia');

    expect(field('Name')).toHaveValue('Access Nova Scotia');
    expect(field('Type')).toHaveValue('access_nova_scotia');
    expect(field('Saturday period 1 opens')).toHaveValue('09:00');
    expect(screen.getByText('Last verified: never')).toBeVisible();
  });

  it('Save keeps the verified date; Save & mark verified sets it', async () => {
    const user = userEvent.setup();
    await openPlace('Access Nova Scotia');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');
    expect(within(row('Access Nova Scotia')).getByText('Never')).toBeVisible();

    await user.click(within(row('Access Nova Scotia')).getByRole('link', { name: 'Edit Access Nova Scotia' }));
    await user.click(await screen.findByRole('button', { name: 'Save & mark verified' }));
    await screen.findByRole('table');

    expect(within(row('Access Nova Scotia')).queryByText('Never')).toBeNull();
  });

  it('turns it off and on without losing unsaved changes', async () => {
    const user = userEvent.setup();
    await openPlace('Access Nova Scotia');
    await fill(user, 'Phone', '902-555-0199');

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await screen.findByRole('button', { name: 'Turn on' });

    expect(field('Phone')).toHaveValue('902-555-0199');
    expect(screen.getByText(/tasks linked to it keep it/i)).toBeVisible();
  });

  it('keeps what was typed when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(placesAdminApi, 'updatePlace').mockRejectedValueOnce(new TypeError('offline'));
    await openPlace('Access Nova Scotia');
    await fill(user, 'Phone', '902-555-0199');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't save that. Please try again.",
    );
    expect(field('Phone')).toHaveValue('902-555-0199');
  });

  it('says so when there is no such place', async () => {
    renderApp('/admin/places/9999');

    expect(await screen.findByText('Place not found.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'All places' })).toHaveAttribute(
      'href',
      '/admin/places',
    );
  });

  it('offers Retry when it does not load', async () => {
    const user = userEvent.setup();
    const [first] = await placesAdminApi.listPlaces();
    vi.spyOn(placesAdminApi, 'listPlaces').mockRejectedValueOnce(new Error('down'));
    renderApp(`/admin/places/${first.id}`);

    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { level: 1, name: first.name })).toBeVisible();
  });
});
