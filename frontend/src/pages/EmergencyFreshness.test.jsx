import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emergencyApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

const consulateSection = () => screen.getByRole('region', { name: 'Consulate' });
const callIndia = (phone) =>
  within(consulateSection()).findByRole('link', {
    name: `Call High Commission of India, ${phone}`,
  });

function showTab(state) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  return act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function withPhone(data, phone) {
  return { ...data, consulate: { ...data.consulate, phone } };
}

describe('Emergency page stays up to date (#64 AC4)', () => {
  let saved;

  beforeEach(async () => {
    await logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
    saved = await emergencyApi.getEmergencyContacts();
  });

  it("shows an admin's edit when the student comes back to the open page", async () => {
    renderApp('/emergency');
    await callIndia('613-555-0150');
    vi.spyOn(emergencyApi, 'getEmergencyContacts').mockResolvedValue(
      withPhone(saved, '613-555-0199'),
    );

    await showTab('visible');

    expect(await callIndia('613-555-0199')).toBeVisible();
  });

  it('asks for nothing when the student leaves the page', async () => {
    renderApp('/emergency');
    await callIndia('613-555-0150');
    const request = vi.spyOn(emergencyApi, 'getEmergencyContacts');

    await showTab('hidden');

    expect(request).not.toHaveBeenCalled();
  });

  it('keeps the newest answer when an older request finishes last', async () => {
    let finishFirst;
    vi.spyOn(emergencyApi, 'getEmergencyContacts')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValue(withPhone(saved, '613-555-0199'));
    renderApp('/emergency');
    await screen.findByRole('region', { name: 'Consulate' });
    await showTab('visible');
    await callIndia('613-555-0199');

    await act(async () => finishFirst(saved));

    expect(await callIndia('613-555-0199')).toBeVisible();
  });
});
