import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/renderApp';
import { signUp } from '../api/mockAuthApi';

const EMAIL = 'new.student@dal.ca';

describe('Check your email page', () => {
  it('tells the student where the verification link was sent', () => {
    renderApp('/check-email', { email: EMAIL });

    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });

  it('resends and disables Resend for 60 seconds after each tap', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/check-email', { email: EMAIL });
    const resend = screen.getByRole('button', { name: /Resend email/ });

    await user.click(resend);
    expect(await screen.findByText('We sent another verification email.')).toBeInTheDocument();
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`re-sent to ${EMAIL}`));
    expect(resend).toBeDisabled();
    expect(resend).toHaveTextContent('Resend email (1:00)');

    act(() => vi.advanceTimersByTime(59_000));
    expect(resend).toBeDisabled();

    act(() => vi.advanceTimersByTime(1_500));
    expect(resend).toBeEnabled();
    expect(resend).toHaveTextContent(/^Resend email$/);

    await user.click(resend);
    await vi.waitFor(() => expect(resend).toBeDisabled());
  });

  it('Continue for now goes straight to onboarding without verifying', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    const user = userEvent.setup();
    renderApp('/check-email', { email: EMAIL });

    await user.click(screen.getByRole('button', { name: 'Continue for now' }));

    expect(
      await screen.findByRole('heading', { name: 'Which school are you starting at?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Verify your email' })).toBeInTheDocument();
  });

  it('sends the student back to sign up when no email is known', () => {
    renderApp('/check-email');

    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });
});
