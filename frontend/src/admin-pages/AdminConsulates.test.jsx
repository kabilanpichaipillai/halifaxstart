import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consulatesAdminApi } from '../admin-api/index.js';
import { adminLogIn, logIn, logOut, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

const field = (name) => screen.getByLabelText(name);
const row = (country) => screen.getByRole('row', { name: new RegExp(`^${country}`) });
const countries = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((item) => within(item).getAllByRole('cell')[0].textContent);

async function signInAdmin() {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
}

async function openList() {
  renderApp('/admin/consulates');
  await screen.findByRole('table');
}

async function openIndia() {
  renderApp('/admin/consulates/in');
  await screen.findByRole('heading', { level: 1, name: 'India' });
}

async function fill(user, name, value) {
  await user.clear(field(name));
  if (value) await user.type(field(name), value);
}

/** Signs the admin out and opens the Emergency page as the seeded student, who is from India. */
async function openEmergencyAsStudent() {
  cleanup();
  await logOut();
  await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
  renderApp('/emergency');
  return screen.findByRole('region', { name: 'Consulate' });
}

describe('Admin consulates list (#64, A4)', () => {
  beforeEach(signInAdmin);

  it('is in the admin menu and lists the 15 initial countries by name (AC3)', async () => {
    const user = userEvent.setup();
    renderApp('/admin/schools');
    await user.click(await screen.findByRole('link', { name: 'Consulates' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Consulates' })).toBeVisible();
    await screen.findByRole('table');
    expect(countries()).toHaveLength(15);
    expect(countries()[0]).toBe('Bangladesh');
    expect(within(row('India')).getByText('High Commission of India')).toBeVisible();
    expect(within(row('India')).getByText('Never')).toBeVisible();
  });

  it.each([
    ['country', 'niger', ['Nigeria']],
    ['city without accents', 'montreal', ['Brazil', 'China', 'Mexico', 'Pakistan', 'South Korea']],
    ['office', 'high commission of india', ['India']],
  ])('searches by %s', async (_name, query, expected) => {
    const user = userEvent.setup();
    await openList();

    await user.type(screen.getByRole('searchbox', { name: 'Search consulates' }), query);

    expect(countries()).toEqual(expected);
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    await openList();

    await user.type(screen.getByRole('searchbox', { name: 'Search consulates' }), 'zzz');

    expect(screen.getByText('No consulates match your search.')).toBeVisible();
  });

  it('filters by whether students see it', async () => {
    const user = userEvent.setup();
    const india = (await consulatesAdminApi.listConsulates()).find((c) => c.country_code === 'IN');
    await consulatesAdminApi.setConsulateActive(india.id, false);
    await openList();

    await user.selectOptions(field('Show'), 'Turned off');
    expect(countries()).toEqual(['India']);

    await user.selectOptions(field('Show'), 'Shown to students');
    expect(countries()).toHaveLength(14);
  });

  it('sorts the longest unverified first', async () => {
    const user = userEvent.setup();
    const all = await consulatesAdminApi.listConsulates();
    const bangladesh = all.find((c) => c.country_code === 'BD');
    await consulatesAdminApi.updateConsulate(bangladesh.id, {
      office_name: bangladesh.office_name,
      city: bangladesh.city,
      address: bangladesh.address,
      phone: bangladesh.phone,
      email: bangladesh.email,
      official_url: bangladesh.official_url,
      mark_verified: true,
    });
    await openList();

    await user.selectOptions(field('Sort by'), 'Last verified, oldest first');

    expect(countries().at(-1)).toBe('Bangladesh');
  });

  it('offers Retry when the list does not load', async () => {
    const user = userEvent.setup();
    vi.spyOn(consulatesAdminApi, 'listConsulates').mockRejectedValueOnce(new Error('down'));
    renderApp('/admin/consulates');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load consulates.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('table')).toBeVisible();
  });
});

describe('Admin consulates access (#64, A4)', () => {
  it('shows Not allowed to a student', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/admin/consulates');

    expect(await screen.findByRole('heading', { name: /don.t have access/i })).toBeVisible();
  });

  it('sends a signed-out visitor to the admin sign-in', async () => {
    renderApp('/admin/consulates/new');

    await waitFor(() => expect(screen.queryByText('Add consulate')).toBeNull());
    expect(await screen.findByLabelText(/password/i)).toBeVisible();
  });
});

describe('Add a consulate (#64, AC1)', () => {
  beforeEach(signInAdmin);

  async function fillBotswana(user) {
    await user.type(field('Country'), 'Botswana');
    await user.click(screen.getByRole('option', { name: 'Botswana' }));
    await fill(user, 'Office name', 'High Commission of Botswana');
    await fill(user, 'City', 'Ottawa');
    await fill(user, 'Address', '1 Test Street, Ottawa, ON K1A 0A1');
    await fill(user, 'Phone', '613-555-0150');
    await fill(user, 'Website', 'https://example.org/botswana');
  }

  it('adds it to the list', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(screen.getByRole('link', { name: 'Add consulate' }));
    await fillBotswana(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Botswana saved.')).toBeVisible();
    expect(await screen.findByRole('row', { name: /^Botswana/ })).toBeVisible();
  });

  it('explains every missing detail and saves nothing', async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(consulatesAdminApi, 'createConsulate');
    renderApp('/admin/consulates/new');
    await user.click(await screen.findByRole('button', { name: 'Save' }));

    // Country, office, city, address, phone and website; email is optional.
    expect(screen.getAllByRole('alert')).toHaveLength(6);
    expect(field('Phone')).toHaveAccessibleDescription(/phone number/);
    expect(create).not.toHaveBeenCalled();
  });

  it('says so when the country already has a consulate, keeping what was typed', async () => {
    const user = userEvent.setup();
    renderApp('/admin/consulates/new');
    await screen.findByRole('button', { name: 'Save' });
    await fillBotswana(user);
    await fill(user, 'Country', 'India');
    await user.click(screen.getByRole('option', { name: 'India' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That country already has a consulate',
    );
    expect(field('Office name')).toHaveValue('High Commission of Botswana');
  });
});

describe('Edit a consulate (#64, AC2 and AC4)', () => {
  beforeEach(signInAdmin);

  it('opens with the saved details and the country fixed', async () => {
    await openIndia();

    expect(field('Office name')).toHaveValue('High Commission of India');
    expect(field('Phone')).toHaveValue('613-555-0150');
    expect(screen.queryByRole('combobox', { name: 'Country' })).toBeNull();
    expect(screen.getByText('Last verified: never')).toBeVisible();
  });

  it('shows the new phone number on the student Emergency page', async () => {
    const user = userEvent.setup();
    await openIndia();
    await fill(user, 'Phone', '613-555-0199');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('India saved.');

    const section = await openEmergencyAsStudent();

    expect(
      await within(section).findByRole('link', {
        name: 'Call High Commission of India, 613-555-0199',
      }),
    ).toHaveAttribute('href', 'tel:+16135550199');
  });

  it('Save keeps the verified date; Save & mark verified sets it', async () => {
    const user = userEvent.setup();
    await openIndia();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('table');
    expect(within(row('India')).getByText('Never')).toBeVisible();

    await user.click(within(row('India')).getByRole('link', { name: 'Edit India' }));
    await user.click(await screen.findByRole('button', { name: 'Save & mark verified' }));
    await screen.findByRole('table');

    expect(within(row('India')).queryByText('Never')).toBeNull();
  });

  it('turning it off gives students the directory link, and it can be turned back on', async () => {
    const user = userEvent.setup();
    await openIndia();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeVisible();
    const section = await openEmergencyAsStudent();
    expect(
      await within(section).findByRole('link', { name: /Find your embassy or consulate/ }),
    ).toBeVisible();

    cleanup();
    await logOut();
    await signInAdmin();
    await openIndia();
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByRole('button', { name: 'Turn off' })).toBeVisible();
  });

  it('keeps unsaved changes when it is turned off', async () => {
    const user = userEvent.setup();
    await openIndia();
    await fill(user, 'City', 'Toronto');

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await screen.findByRole('button', { name: 'Turn on' });

    expect(field('City')).toHaveValue('Toronto');
  });

  it('keeps what was typed when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(consulatesAdminApi, 'updateConsulate').mockRejectedValueOnce(new TypeError('offline'));
    await openIndia();
    await fill(user, 'City', 'Toronto');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't save that. Please try again.",
    );
    expect(field('City')).toHaveValue('Toronto');
  });

  it('says so when there is no such consulate', async () => {
    renderApp('/admin/consulates/zz');

    expect(await screen.findByText('Consulate not found.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'All consulates' })).toHaveAttribute(
      'href',
      '/admin/consulates',
    );
  });

  it('offers Retry when it does not load', async () => {
    const user = userEvent.setup();
    vi.spyOn(consulatesAdminApi, 'listConsulates').mockRejectedValueOnce(new Error('down'));
    renderApp('/admin/consulates/in');

    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'India' })).toBeVisible();
  });
});
