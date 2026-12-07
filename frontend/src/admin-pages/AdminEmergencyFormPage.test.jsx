import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { listContacts, resetMockEmergency } from '../admin-api/mockEmergencyAdminApi';
import AdminEmergencyFormPage from './AdminEmergencyFormPage';
import AdminEmergencyPage from './AdminEmergencyPage';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// A10, #118/#162: add and edit one emergency number.
function renderAt(path) {
  return render(
    <MemoryRouter future={ROUTER_FUTURE_FLAGS} initialEntries={[path]}>
      <Routes>
        <Route path="/admin/emergency" element={<AdminEmergencyPage />} />
        <Route path="/admin/emergency/new" element={<AdminEmergencyFormPage />} />
        <Route path="/admin/emergency/:id" element={<AdminEmergencyFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillNumber(user, { name = 'Dal Counselling', phone = '902-555-0188' } = {}) {
  await user.selectOptions(screen.getByLabelText('Section'), 'Mental health');
  await user.type(screen.getByLabelText('Name'), name);
  await user.type(screen.getByLabelText('Phone number'), phone);
}

describe('Admin Emergency form: add', () => {
  beforeEach(() => resetMockEmergency());

  it('asks for what is missing', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');

    await user.click(await screen.findByRole('button', { name: 'Add number' }));

    expect(screen.getByText('Choose a section.')).toBeInTheDocument();
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText(/Enter a phone number with at least 3 digits/)).toBeInTheDocument();
  });

  it('refuses a phone number that cannot be dialled', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    await fillNumber(user, { phone: 'call me' });
    await user.click(screen.getByRole('button', { name: 'Add number' }));

    expect(screen.getByText(/Enter a phone number with at least 3 digits/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Emergency contacts' })).toBeNull();
  });

  it('accepts a three digit line such as 988', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    await fillNumber(user, { name: 'Crisis line', phone: '988' });
    await user.click(screen.getByRole('button', { name: 'Add number' }));

    expect(await screen.findByRole('row', { name: /Crisis line/ })).toBeInTheDocument();
  });

  it('refuses a sort order that is not a whole number', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    await fillNumber(user);
    await user.clear(screen.getByLabelText('Order on the page'));
    await user.type(screen.getByLabelText('Order on the page'), '-1');
    await user.click(screen.getByRole('button', { name: 'Add number' }));

    expect(screen.getByText('Enter a whole number from 0 to 10000.')).toBeInTheDocument();
  });

  it('saves a number for every student, verified today, and goes back to the list', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    expect(screen.getByText('A new number is saved as verified today.')).toBeInTheDocument();
    await fillNumber(user);
    await user.click(screen.getByRole('button', { name: 'Add number' }));

    const row = await screen.findByRole('row', { name: /Dal Counselling/ });
    expect(row).toHaveTextContent('Every student');
    const saved = (await listContacts()).find((c) => c.name === 'Dal Counselling');
    expect(saved).toMatchObject({
      section: 'mental_health',
      phone: '902-555-0188',
      school_id: null,
      is_active: true,
    });
    expect(saved.last_verified_at).toBeTruthy();
    expect(saved.slug).toBe('dal-counselling');
  });

  it('saves a campus number for one school', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    await fillNumber(user, { name: 'SMU Counselling' });
    await user.selectOptions(screen.getByLabelText('Shows to'), "Saint Mary's University");
    await user.click(screen.getByRole('button', { name: 'Add number' }));

    await screen.findByRole('row', { name: /SMU Counselling/ });
    const saved = (await listContacts()).find((c) => c.name === 'SMU Counselling');
    expect(saved.school_id).toBe(2);
    expect(saved.school_short_name).toBeTruthy();
  });

  it('does not offer a school that is turned off', async () => {
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });

    expect(screen.queryByRole('option', { name: 'Closed College' })).toBeNull();
  });
});

describe('Admin Emergency form: edit', () => {
  beforeEach(() => resetMockEmergency());

  it('opens a number with its details filled in', async () => {
    renderAt('/admin/emergency/5');

    expect(await screen.findByRole('heading', { name: 'Dalhousie Security' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Dalhousie Security');
    expect(screen.getByLabelText('Phone number')).toHaveValue('902-494-4109');
    expect(screen.getByLabelText('Section')).toHaveValue('campus_security');
    expect(screen.getByLabelText('Shows to')).toHaveValue('1');
  });

  it('says a number is not found', async () => {
    renderAt('/admin/emergency/999');

    expect(await screen.findByText('Number not found.')).toBeInTheDocument();
  });

  it('plain Save keeps the verified date', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/1');
    await screen.findByRole('heading', { name: 'Emergency services' });
    const before = (await listContacts()).find((c) => c.id === 1).last_verified_at;

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Emergency (police, fire, ambulance)');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('row', { name: /police, fire, ambulance/ });
    const saved = (await listContacts()).find((c) => c.id === 1);
    expect(saved.last_verified_at).toBe(before);
    expect(saved.updated_by_email).toBeTruthy();
  });

  it('Save and Mark Verified stamps the date now', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/2');
    await screen.findByRole('heading', { name: /crisis line/ });
    expect(screen.getByText(/Not verified yet/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save & Mark Verified' }));

    await screen.findByRole('heading', { name: 'Emergency contacts' });
    const saved = (await listContacts()).find((c) => c.id === 2);
    expect(saved.last_verified_at).toBeTruthy();
  });

  it('turns a number off and on, without touching the form', async () => {
    const user = userEvent.setup();
    renderAt('/admin/emergency/1');
    await screen.findByRole('heading', { name: 'Emergency services' });
    expect(screen.getByText('This number is active: students can see it.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(
      await screen.findByText('This number is turned off: students can not see it.'),
    ).toBeInTheDocument();
    expect((await listContacts()).find((c) => c.id === 1).is_active).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText('This number is active: students can see it.')).toBeInTheDocument();
  });

  it('opens a turned off number and offers to turn it on', async () => {
    renderAt('/admin/emergency/7');

    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument();
  });
});

// #180: the name and order limits, pinned before check() is split up.
describe('Admin Emergency form: limits', () => {
  beforeEach(() => resetMockEmergency());

  async function submit(user, { name, order }) {
    renderAt('/admin/emergency/new');
    await screen.findByRole('heading', { name: 'Add number' });
    await fillNumber(user, { name });
    await user.clear(screen.getByLabelText('Order on the page'));
    if (order !== '') await user.type(screen.getByLabelText('Order on the page'), order);
    await user.click(screen.getByRole('button', { name: 'Add number' }));
  }

  it.each([
    ['a name over 255 characters', { name: 'x'.repeat(256), order: '1' }, 'Use at most 255 characters.'],
    ['a name of only spaces', { name: '   ', order: '1' }, 'Enter a name.'],
    ['no order', { name: 'Line', order: '' }, 'Enter a whole number from 0 to 10000.'],
    ['a decimal order', { name: 'Line', order: '1.5' }, 'Enter a whole number from 0 to 10000.'],
    ['an order over 10000', { name: 'Line', order: '10001' }, 'Enter a whole number from 0 to 10000.'],
    ['an order that is not a number', { name: 'Line', order: 'abc' }, 'Enter a whole number from 0 to 10000.'],
  ])('refuses %s', async (_, input, message) => {
    const user = userEvent.setup();
    await submit(user, input);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it.each([
    ['a name of 255 and order 0', { name: 'y'.repeat(255), order: '0' }],
    ['order 10000', { name: 'Last line', order: '10000' }],
  ])('accepts %s', async (_, input) => {
    const user = userEvent.setup();
    await submit(user, input);
    expect(await screen.findByRole('heading', { name: 'Emergency contacts' })).toBeInTheDocument();
  });
});
