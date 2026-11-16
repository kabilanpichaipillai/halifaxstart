import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, emergencyApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD, signUp } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

const SECTION_TITLES = [
  'Emergency',
  'Campus security',
  'Mental health',
  'Health',
  'Non-emergency police',
  'Consulate',
  'All consulates',
];

const section = (name) => screen.getByRole('region', { name });

async function renderEmergencyAs(email) {
  await signUp({ email, password: 'abcd1234' });
  renderApp('/emergency');
  await screen.findByText(/^Numbers for .* students\.$/);
  // Wait for the campus rows from the API, not just the bundled general numbers.
  await within(section('Campus security')).findByRole('link', { name: /^Call / });
}

describe('Emergency page', () => {
  it('opens with the 911 line, the five sections in order, then the consulate', async () => {
    renderApp('/emergency');

    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency' })).toBeVisible();
    expect(screen.getByText('If someone is in immediate danger, call 911.')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      SECTION_TITLES,
    );
  });

  it('makes every number a tel: link that dials on a phone', async () => {
    await renderEmergencyAs('student@dal.ca');

    const links = screen.getAllByRole('link', { name: /^Call / });
    expect(links.length).toBeGreaterThanOrEqual(8);
    for (const link of links) expect(link.getAttribute('href')).toMatch(/^tel:\+?\d+$/);

    expect(within(section('Emergency')).getByRole('link', { name: 'Call Police, Fire, Ambulance, 911' })).toHaveAttribute(
      'href',
      'tel:911',
    );
    expect(
      within(section('Mental health')).getByRole('link', { name: /Provincial Crisis Line/ }),
    ).toHaveAttribute('href', 'tel:+18884298167');
    expect(within(section('Health')).getByRole('link', { name: 'Call Nurse Line, 811' })).toHaveAttribute(
      'href',
      'tel:811',
    );
    expect(
      within(section('Non-emergency police')).getByRole('link', { name: /Halifax Regional Police/ }),
    ).toHaveAttribute('href', 'tel:+19024905020');
  });

  it('shows the campus numbers for the student’s school', async () => {
    await renderEmergencyAs('student@dal.ca');

    expect(screen.getByText('Numbers for Dalhousie University students.')).toBeVisible();
    const security = within(section('Campus security')).getByRole('link', { name: /^Call / });
    expect(security).toHaveAccessibleName('Call Dalhousie University, 902-494-4109');
    expect(security).toHaveAttribute('href', 'tel:+19024944109');
    expect(within(section('Mental health')).getByText('Campus Counselling')).toBeVisible();
    expect(within(section('Health')).getByText('Campus Health Centre')).toBeVisible();
    expect(within(section('Health')).getByText('Walk-in Clinic')).toBeVisible();
  });

  it('shows each number as two lines: the name in bold, then the number', async () => {
    await renderEmergencyAs('student@smu.ca');

    const lines = (link) =>
      [...link.querySelectorAll('.contact__info > span')].map((line) => line.textContent);
    const row = (sectionName, name) =>
      within(section(sectionName)).getByRole('link', { name: new RegExp(`^Call ${name},`) });

    expect(lines(row('Emergency', 'Police, Fire, Ambulance'))).toEqual([
      'Police, Fire, Ambulance',
      '911',
    ]);
    expect(lines(row('Campus security', "Saint Mary's University"))).toEqual([
      "Saint Mary's University",
      '902-555-0120',
    ]);
    expect(lines(row('Mental health', 'Provincial Crisis Line'))).toEqual([
      'Provincial Crisis Line',
      '888-429-8167',
    ]);
    expect(lines(row('Mental health', 'Campus Counselling'))).toEqual([
      'Campus Counselling',
      '902-555-0121',
    ]);
    expect(screen.getByText('Police, Fire, Ambulance')).toHaveClass('contact__name');
  });

  it('gives Dal and SMU accounts different campus security numbers', async () => {
    await renderEmergencyAs('student@dal.ca');
    const dal = within(section('Campus security')).getByRole('link', { name: /^Call / });
    const dalHref = dal.getAttribute('href');
    cleanup();

    await renderEmergencyAs('student@smu.ca');
    const smu = within(section('Campus security')).getByRole('link', { name: /^Call / });

    expect(screen.getByText("Numbers for Saint Mary's University students.")).toBeVisible();
    expect(smu).toHaveAccessibleName("Call Saint Mary's University, 902-555-0120");
    expect(smu.getAttribute('href')).not.toBe(dalHref);
  });

  it('shows the general numbers and asks for a school when none is known', async () => {
    renderApp('/emergency');

    const campus = section('Campus security');
    expect(await within(campus).findByRole('link', { name: 'Add your school in Profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(within(campus).queryByRole('link', { name: /^Call / })).toBeNull();
    expect(screen.getByText('Numbers for students in Halifax.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Call Police, Fire, Ambulance, 911' })).toBeVisible();
  });

  it('opens offline after having been opened once, with the date it was saved', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
    await renderEmergencyAs('student@dal.ca');
    cleanup();

    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');

    // The saved copy is there straight away, before the failed refresh.
    expect(
      within(section('Campus security')).getByRole('link', { name: /Dalhousie University/ }),
    ).toHaveAttribute('href', 'tel:+19024944109');
    expect(
      await screen.findByText("You're offline. These numbers were saved on October 19, 2026."),
    ).toBeVisible();
  });

  it('says it is offline when the browser has no connection (e.g. DevTools "Offline")', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
    await renderEmergencyAs('student@dal.ca');
    cleanup();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderApp('/emergency');

    expect(
      await screen.findByText("You're offline. These numbers were saved on October 19, 2026."),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /Dalhousie University/ })).toBeVisible();
  });

  it('shows the offline message as soon as the connection drops', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
    await renderEmergencyAs('student@dal.ca');
    expect(screen.queryByRole('status')).toBeNull();

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(
      screen.getByText("You're offline. These numbers were saved on October 19, 2026."),
    ).toBeVisible();
  });

  it('still shows the numbers that are the same for everyone offline on a first visit', async () => {
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    renderApp('/emergency');

    expect(
      await screen.findByText("You're offline. Your campus numbers will show once you're back online."),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Call Police, Fire, Ambulance, 911' })).toHaveAttribute('href', 'tel:911');
    expect(screen.getByRole('link', { name: 'Call Nurse Line, 811' })).toBeVisible();
    expect(
      within(section('Campus security')).getByText(
        "Your campus security number isn't available right now.",
      ),
    ).toBeVisible();
  });

  it('keeps the saved copy and says so when the server fails', async () => {
    await renderEmergencyAs('student@dal.ca');
    cleanup();

    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockRejectedValue(new ApiError(500));
    renderApp('/emergency');

    expect(await screen.findByText(/^We couldn't update these numbers\./)).toBeVisible();
    expect(screen.getByRole('link', { name: /Dalhousie University/ })).toBeVisible();
  });
});

describe('Getting to the Emergency page', () => {
  it('takes one tap from the header icon on any screen', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/checklist');

    await user.click(await screen.findByRole('link', { name: 'Emergency contacts' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency' })).toBeVisible();
  });

  it('is linked from the Profile menu', async () => {
    const user = userEvent.setup();
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    renderApp('/profile');

    const menu = await screen.findByRole('list', { name: 'Profile menu' });
    await user.click(within(menu).getByRole('link', { name: 'Emergency contacts' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency' })).toBeVisible();
    expect(await screen.findByText('Numbers for Dalhousie University students.')).toBeVisible();
  });

  it('does not ask a signed-out visitor to log in', async () => {
    renderApp('/emergency');

    expect(await screen.findByRole('heading', { level: 1, name: 'Emergency' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });
});
