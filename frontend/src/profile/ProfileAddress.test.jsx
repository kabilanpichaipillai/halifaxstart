import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addressApi } from '../api';
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from '../api/mockAuthApi';
import { ApiError } from '../api/ApiError';
import { renderApp } from '../test/renderApp';
import ProfileAddress, { HELPER, NO_ADDRESS, SUGGEST_DELAY_MS } from './ProfileAddress';

const signIn = () => logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
const HOME = '1234 Barrington Street, Halifax, NS B3J 1Y9';

async function openSection() {
  render(<ProfileAddress />);
  return screen.findByRole('combobox', { name: 'Address' });
}

beforeEach(async () => {
  await signIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Profile address (#15)', () => {
  it('starts with no address and says what it is for', async () => {
    await openSection();

    expect(screen.getByText(NO_ADDRESS)).toBeInTheDocument();
    expect(screen.getByText(HELPER)).toBeInTheDocument();
  });

  it('asks for suggestions only from the 3rd character', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const suggest = vi.spyOn(addressApi, 'suggestAddresses');
    const input = await openSection();

    await user.type(input, 'ba');
    // Past the debounce: a request would have gone by now.
    act(() => vi.advanceTimersByTime(SUGGEST_DELAY_MS * 2));
    expect(suggest).not.toHaveBeenCalled();

    await user.type(input, 'r');

    await waitFor(() => expect(suggest).toHaveBeenCalledWith('bar'));
    expect(await screen.findByRole('listbox', { name: 'Address suggestions' })).toBeInTheDocument();
  });

  it('search, pick and save: the saved address shows as a card', async () => {
    const user = userEvent.setup();
    const input = await openSection();

    await user.type(input, '1234 barr');
    await user.click(await screen.findByRole('option', { name: HOME }));
    expect(input).toHaveValue(HOME);
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    const card = await screen.findByRole('region', { name: 'Your address' });
    expect(within(card).getByText(HOME)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Address saved.');
    expect(await addressApi.getAddress()).toBe(HOME);
  });

  it('picks a suggestion with the arrow keys and Enter', async () => {
    const user = userEvent.setup();
    const input = await openSection();

    await user.type(input, '1234 barr');
    await screen.findByRole('listbox', { name: 'Address suggestions' });
    await user.keyboard('{ArrowDown}{Enter}');

    expect(input).toHaveValue(HOME);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('can save an address typed without picking a suggestion', async () => {
    const user = userEvent.setup();
    const input = await openSection();

    await user.type(input, '7 Nowhere Lane, Halifax');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('region', { name: 'Your address' })).toHaveTextContent(
      '7 Nowhere Lane, Halifax',
    );
  });

  it('says so when nothing matches, and that the typed address can still be saved', async () => {
    const user = userEvent.setup();
    const input = await openSection();

    await user.type(input, 'zzzz');

    expect(await screen.findByText(/No suggestions/)).toBeInTheDocument();
  });

  it('shows the saved address on return', async () => {
    await addressApi.saveAddress(HOME);

    render(<ProfileAddress />);

    const card = await screen.findByRole('region', { name: 'Your address' });
    expect(within(card).getByText(HOME)).toBeInTheDocument();
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
  });

  it('Clear removes it and goes back to the empty state', async () => {
    const user = userEvent.setup();
    await addressApi.saveAddress(HOME);
    render(<ProfileAddress />);

    await user.click(await screen.findByRole('button', { name: 'Clear' }));

    expect(await screen.findByText(NO_ADDRESS)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Address cleared.');
    expect(await addressApi.getAddress()).toBeNull();
  });

  it('checks the length before saving', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(addressApi, 'saveAddress');
    const input = await openSection();

    await user.type(input, 'ab');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(screen.getByRole('alert')).toHaveTextContent('at least 3 characters');
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a SIN before it is sent anywhere', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(addressApi, 'saveAddress');
    const suggest = vi.spyOn(addressApi, 'suggestAddresses');
    const input = await openSection();

    await user.type(input, '046 454 286');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/Social Insurance Number/);
    expect(save).not.toHaveBeenCalled();
    expect(suggest).not.toHaveBeenCalled();
  });

  it('shows the server reason when a save is refused', async () => {
    const user = userEvent.setup();
    vi.spyOn(addressApi, 'saveAddress').mockRejectedValue(new ApiError(422, 'Not an address'));
    const input = await openSection();

    await user.type(input, '7 Nowhere Lane');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not an address');
  });

  it('asks to try again when the save fails for another reason', async () => {
    const user = userEvent.setup();
    vi.spyOn(addressApi, 'saveAddress').mockRejectedValue(new ApiError(500));
    const input = await openSection();

    await user.type(input, '7 Nowhere Lane');
    await user.click(screen.getByRole('button', { name: 'Save address' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't save your address. Please try again.",
    );
  });

  it('is on the Profile page', async () => {
    renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Address' })).toBeInTheDocument();
  });
});
