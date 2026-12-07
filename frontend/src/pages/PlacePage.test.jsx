import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { MOCK_PLACES } from '../api/mockPlaces';
import { hoursToday, upcomingClosures } from '../checklist/places';
import { renderApp } from '../test/renderApp';
import { todayInHalifax } from '../utils/dates';

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
const place = MOCK_PLACES['service-canada-halifax'];

describe('Place page (#57 source chips)', () => {
  it('shows the office: name, address, phone, today’s hours and coming closures', async () => {
    await signIn();
    renderApp('/places/service-canada-halifax');

    expect(await screen.findByRole('heading', { level: 1, name: place.name })).toBeInTheDocument();
    const today = todayInHalifax();
    expect(screen.getByText(place.address)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: place.phone })).toHaveAttribute(
      'href',
      `tel:${place.phone.replace(/[^\d+]/g, '')}`,
    );
    expect(screen.getByText(hoursToday(place, today))).toBeInTheDocument();
    for (const closure of upcomingClosures(place, today)) {
      expect(screen.getByText(closure.label)).toBeInTheDocument();
    }
  });

  it('links to directions in the phone’s maps app (Q15)', async () => {
    await signIn();
    renderApp('/places/service-canada-halifax');

    await screen.findByRole('heading', { level: 1, name: place.name });
    expect(screen.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
      'href',
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.address)}`,
    );
  });

  it('says so when the place does not exist, instead of a blank page', async () => {
    await signIn();
    renderApp('/places/nowhere');

    expect(await screen.findByText('We couldn’t find that place.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get directions' })).toBeNull();
  });

  it('sends a signed-out visitor to sign in', async () => {
    renderApp('/places/service-canada-halifax');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
