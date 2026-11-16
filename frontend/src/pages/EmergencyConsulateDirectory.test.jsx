import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { emergencyApi } from '../api';
import { MOCK_CONSULATES, setMockHomeCountry } from '../api/mockConsulates';
import { signUp } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

// #64: the 15 home countries Group 6 named (Iran has no mission in Canada; Mexico takes its place).
const FIFTEEN_COUNTRIES = [
  'Bangladesh',
  'Brazil',
  'China',
  'France',
  'India',
  'Mexico',
  'Nepal',
  'Nigeria',
  'Pakistan',
  'Philippines',
  'Saudi Arabia',
  'South Korea',
  'United Kingdom',
  'United States',
  'Vietnam',
];

const directory = () => screen.getByRole('region', { name: 'All consulates' });
const countryRow = (name) =>
  within(directory()).getByRole('button', { name: new RegExp(`^${name}\\b`) });

async function openEmergencyPage() {
  renderApp('/emergency');
  return screen.findByRole('region', { name: 'All consulates' });
}

describe('All consulates box (#64)', () => {
  it('lists the 15 countries as collapsed rows, below the student’s own consulate', async () => {
    const box = await openEmergencyPage();

    const rows = within(box).getAllByRole('button');
    expect(rows.map((row) => within(row).getByText(/./, { selector: '.contact__name' }).textContent))
      .toEqual(FIFTEEN_COUNTRIES);
    for (const row of rows) expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(within(box).queryByRole('link')).toBeNull();

    const ownConsulate = screen.getByRole('region', { name: 'Consulate' });
    // DOCUMENT_POSITION_FOLLOWING: the box comes after the student's own consulate.
    expect(ownConsulate.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows a country’s consulate details only after its row is tapped', async () => {
    const user = userEvent.setup();
    await openEmergencyPage();
    const us = MOCK_CONSULATES.US;

    await user.click(countryRow('United States'));

    expect(countryRow('United States')).toHaveAttribute('aria-expanded', 'true');
    expect(within(directory()).getByText(us.office_name)).toBeVisible();
    expect(within(directory()).getByText(us.address)).toBeVisible();
    expect(
      within(directory()).getByRole('link', { name: `Call ${us.office_name}, ${us.phone}` }),
    ).toHaveAttribute('href', 'tel:+19024292480');
    expect(
      within(directory()).getByRole('link', { name: new RegExp(`Open the ${us.office_name} website`) }),
    ).toHaveAttribute('href', us.official_url);
    // No email on file for the US office, so no Email row.
    expect(within(directory()).queryByRole('link', { name: /^Email / })).toBeNull();
  });

  it('hides the details again when the same row is tapped twice', async () => {
    const user = userEvent.setup();
    await openEmergencyPage();

    await user.click(countryRow('France'));
    await user.click(countryRow('France'));

    expect(countryRow('France')).toHaveAttribute('aria-expanded', 'false');
    expect(within(directory()).queryByText(MOCK_CONSULATES.FR.office_name)).toBeNull();
  });

  it('shows one country at a time', async () => {
    const user = userEvent.setup();
    await openEmergencyPage();

    await user.click(countryRow('Mexico'));
    await user.click(countryRow('Vietnam'));

    expect(countryRow('Mexico')).toHaveAttribute('aria-expanded', 'false');
    expect(within(directory()).queryByText(MOCK_CONSULATES.MX.office_name)).toBeNull();
    expect(within(directory()).getByText(MOCK_CONSULATES.VN.office_name)).toBeVisible();
  });

  it('is shown to a student from a country that is not loaded, under the directory link', async () => {
    await signUp({ email: 'student@dal.ca', password: 'abcd1234' });
    setMockHomeCountry('student@dal.ca', 'KE');
    await openEmergencyPage();

    expect(
      within(screen.getByRole('region', { name: 'Consulate' })).getByRole('link', {
        name: 'Find your embassy or consulate in Canada (opens in a new tab)',
      }),
    ).toBeVisible();
    expect(within(directory()).getAllByRole('button')).toHaveLength(15);
  });

  it('still opens offline after the page was visited once', async () => {
    const user = userEvent.setup();
    await openEmergencyPage();
    cleanup();

    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');
    await screen.findByText(/^You're offline\./);
    await user.click(countryRow('Nepal'));

    expect(within(directory()).getByText(MOCK_CONSULATES.NP.office_name)).toBeVisible();
  });

  it('is left out when there is no list to show (first visit offline)', async () => {
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');

    await screen.findByText(/^You're offline\./);
    expect(screen.queryByRole('region', { name: 'All consulates' })).toBeNull();
  });

  // A search field narrows the rows by country or city.
  describe('search', () => {
    const search = () => within(directory()).getByRole('searchbox', { name: 'Search countries' });

    it('narrows the rows to the countries whose name matches, ignoring case and accents', async () => {
      const user = userEvent.setup();
      await openEmergencyPage();

      await user.type(search(), 'MEXI');
      expect(within(directory()).getAllByRole('button').map((row) => row.textContent)).toEqual([
        expect.stringMatching(/^Mexico/),
      ]);

      await user.clear(search());
      await user.type(search(), 'montreal');
      // Matches the city too, accents ignored: the Montréal offices.
      expect(
        within(directory())
          .getAllByRole('button')
          .map((row) => within(row).getByText(/./, { selector: '.contact__name' }).textContent),
      ).toEqual(['Brazil', 'China', 'Mexico', 'Pakistan', 'South Korea']);
    });

    it('says so when no country matches, and shows every row again once cleared', async () => {
      const user = userEvent.setup();
      await openEmergencyPage();

      await user.type(search(), 'Atlantis');
      expect(within(directory()).queryAllByRole('button')).toHaveLength(0);
      expect(within(directory()).getByText('No country matches “Atlantis”.')).toBeVisible();

      await user.clear(search());
      expect(within(directory()).getAllByRole('button')).toHaveLength(15);
    });

    it('keeps an open country open while it still matches', async () => {
      const user = userEvent.setup();
      await openEmergencyPage();

      await user.click(countryRow('Nepal'));
      await user.type(search(), 'nep');

      expect(within(directory()).getByText(MOCK_CONSULATES.NP.office_name)).toBeVisible();
    });

    // The API sends every seeded consulate (122) but lists Group 6's 15 by default.
    describe('beyond the 15 countries', () => {
      const GERMANY = {
        country_code: 'DE',
        country_name: 'Germany',
        office_name: 'Embassy of the Federal Republic of Germany',
        city: 'Ottawa',
        address: '1 Waverley Street, Ottawa, ON K2P 0T8',
        phone: '613-232-1101',
        email: 'info@ottawa.diplo.de',
        official_url: 'https://www.canada.diplo.de',
      };

      function withGermanyOnFile() {
        const consulates = [...Object.values(MOCK_CONSULATES), GERMANY].sort((a, b) =>
          a.country_name.localeCompare(b.country_name, 'en'),
        );
        vi.spyOn(emergencyApi, 'getEmergencyContacts').mockResolvedValue({
          school: null,
          contacts: [],
          home_country: null,
          consulate: null,
          consulates,
          featured_country_codes: Object.keys(MOCK_CONSULATES).sort(),
        });
      }

      it('lists only the 15 countries while the search is empty', async () => {
        withGermanyOnFile();
        await openEmergencyPage();

        expect(within(directory()).getAllByRole('button')).toHaveLength(15);
        expect(within(directory()).queryByRole('button', { name: /^Germany/ })).toBeNull();
      });

      it('finds any other country on file when searched, with its details on tap', async () => {
        const user = userEvent.setup();
        withGermanyOnFile();
        await openEmergencyPage();

        await user.type(search(), 'germ');
        await user.click(countryRow('Germany'));

        expect(within(directory()).getAllByRole('button')).toHaveLength(1);
        expect(within(directory()).getByText(GERMANY.office_name)).toBeVisible();
        expect(
          within(directory()).getByRole('link', { name: `Call ${GERMANY.office_name}, ${GERMANY.phone}` }),
        ).toHaveAttribute('href', 'tel:+16132321101');
      });

      it('searches every country on file by city too', async () => {
        const user = userEvent.setup();
        withGermanyOnFile();
        await openEmergencyPage();

        await user.type(search(), 'ottawa');

        expect(within(directory()).getByRole('button', { name: /^Germany/ })).toBeVisible();
      });

      it('lists every country when the API names no default list (a copy saved before it did)', async () => {
        vi.spyOn(emergencyApi, 'getEmergencyContacts').mockResolvedValue({
          school: null,
          contacts: [],
          home_country: null,
          consulate: null,
          consulates: [GERMANY],
        });
        await openEmergencyPage();

        expect(within(directory()).getByRole('button', { name: /^Germany/ })).toBeVisible();
      });
    });
  });

  it('is left out when the API sends an empty list', async () => {
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockResolvedValue({
      school: null,
      contacts: [],
      home_country: null,
      consulate: null,
      consulates: [],
    });
    renderApp('/emergency');

    await screen.findByRole('region', { name: 'Consulate' });
    expect(screen.queryByRole('region', { name: 'All consulates' })).toBeNull();
  });
});
