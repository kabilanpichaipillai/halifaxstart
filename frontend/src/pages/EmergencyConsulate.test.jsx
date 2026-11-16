import { cleanup, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { emergencyApi } from '../api';
import { setMockHomeCountry } from '../api/mockConsulates';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';
import { CONSULATE_DIRECTORY_URL } from '../emergency/consulate';
import { renderApp } from '../test/renderApp';

const consulateSection = () => screen.getByRole('region', { name: 'Consulate' });
const directoryLink = () =>
  within(consulateSection()).getByRole('link', {
    name: 'Find your embassy or consulate in Canada (opens in a new tab)',
  });

/** Signs up a student from `country` (or none) and opens the Emergency page once it has loaded. */
async function renderAsStudentFrom(country, email = 'student@dal.ca') {
  await signUp({ email, password: 'abcd1234' });
  if (country !== undefined) setMockHomeCountry(email, country);
  renderApp('/emergency');
  await screen.findByText(/^Numbers for .* students\.$/);
}

describe('Consulate section (#64)', () => {
  it('shows the consulate for the student’s home country with every detail', async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/emergency');

    const section = await screen.findByRole('region', { name: 'Consulate' });
    expect(await within(section).findByText('High Commission of India')).toBeVisible();
    expect(within(section).getByText('Ottawa')).toBeVisible();
    expect(within(section).getByText('100 Example Street, Ottawa, ON')).toBeVisible();

    expect(
      within(section).getByRole('link', { name: 'Call High Commission of India, 613-555-0150' }),
    ).toHaveAttribute('href', 'tel:+16135550150');
    expect(
      within(section).getByRole('link', {
        name: 'Email High Commission of India, consular.india@example.org',
      }),
    ).toHaveAttribute('href', 'mailto:consular.india@example.org');
    const website = within(section).getByRole('link', {
      name: 'Open the High Commission of India website (opens in a new tab)',
    });
    expect(website).toHaveAttribute('href', 'https://example.org/india');
    expect(website).toHaveAttribute('target', '_blank');
    expect(website).toHaveAttribute('rel', 'noopener noreferrer');

    expect(within(section).queryByText(/Government of Canada/)).toBeNull();
  });

  it('changes with the home country', async () => {
    await renderAsStudentFrom('NG');

    const section = consulateSection();
    expect(within(section).getByText('High Commission of Nigeria')).toBeVisible();
    expect(within(section).queryByText('High Commission of India')).toBeNull();
    expect(within(section).getByRole('link', { name: /^Call High Commission of Nigeria/ })).toHaveAttribute(
      'href',
      'tel:+16135550170',
    );
  });

  it('leaves out an email row when the consulate has no email', async () => {
    await renderAsStudentFrom('NG');

    expect(within(consulateSection()).queryByRole('link', { name: /^Email / })).toBeNull();
    expect(within(consulateSection()).getByRole('link', { name: /website/ })).toBeVisible();
  });

  it('links to the Government of Canada directory when no consulate matches', async () => {
    // Kenya: not one of the 15 countries with a consulate on file (#64).
    await renderAsStudentFrom('KE');

    expect(directoryLink()).toHaveAttribute('href', CONSULATE_DIRECTORY_URL);
    expect(directoryLink()).toHaveAttribute('target', '_blank');
    expect(within(directoryLink()).getByText('Foreign Representatives in Canada')).toBeVisible();
    expect(within(consulateSection()).getByText(/We don't have your consulate's details yet/)).toBeVisible();
    expect(within(consulateSection()).queryByRole('link', { name: /^Call / })).toBeNull();
  });

  it('links to the directory when the home country is not known yet', async () => {
    await renderAsStudentFrom(undefined);

    expect(directoryLink()).toHaveAttribute('href', CONSULATE_DIRECTORY_URL);
  });

  it('links to the directory for a signed-out visitor, so the section is never empty', async () => {
    renderApp('/emergency');

    expect(
      await within(consulateSection()).findByRole('link', {
        name: 'Find your embassy or consulate in Canada (opens in a new tab)',
      }),
    ).toBeVisible();
  });

  it('is hidden for Canadian students, who have no foreign consulate', async () => {
    await renderAsStudentFrom('CA');

    expect(screen.queryByRole('region', { name: 'Consulate' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Non-emergency police' })).toBeVisible();
  });

  it('shows the saved consulate offline after the page was opened once', async () => {
    await renderAsStudentFrom('IN');
    cleanup();

    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');

    expect(within(consulateSection()).getByText('High Commission of India')).toBeVisible();
    expect(await screen.findByText(/^You're offline\. These numbers were saved on/)).toBeVisible();
  });

  it('still offers the directory offline on a first visit', async () => {
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');

    await screen.findByText(/^You're offline\./);
    expect(directoryLink()).toHaveAttribute('href', CONSULATE_DIRECTORY_URL);
  });

  it('never renders a website that is not an http(s) link', async () => {
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockResolvedValue({
      school: null,
      contacts: [],
      home_country: 'XX',
      consulate: {
        country_code: 'XX',
        country_name: 'Example',
        office_name: 'Example Consulate',
        city: 'Halifax',
        address: '1 Example Street',
        phone: '902-555-0199',
        email: null,
        official_url: 'javascript:alert(1)',
      },
    });
    renderApp('/emergency');

    const section = consulateSection();
    expect(await within(section).findByText('Example Consulate')).toBeVisible();
    expect(within(section).queryByRole('link', { name: /website/ })).toBeNull();
  });
});
