import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/renderApp';
import { signUp, verifyEmail } from '../api/mockAuthApi';

const EMAIL = 'new.student@dal.ca';

function lastVerificationToken() {
  const line = console.info.mock.calls.map(([text]) => text).at(-1);
  return line.match(/\/verify-email\?token=([0-9a-f]+)/)[1];
}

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

  it('has no way past it until the activation link is opened', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    const token = lastVerificationToken();
    const user = userEvent.setup();
    renderApp('/check-email', { email: EMAIL });
    const confirmed = await screen.findByRole('button', { name: "I've confirmed my email" });

    expect(screen.queryByRole('button', { name: 'Continue for now' })).toBeNull();
    await user.click(confirmed);
    expect(await screen.findByText(/Your email isn't confirmed yet/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();

    // Opened in the inbox (another tab), then back here.
    await verifyEmail(token);
    await user.click(screen.getByRole('button', { name: "I've confirmed my email" }));

    expect(
      await screen.findByRole('heading', { name: 'Which school are you starting at?' }),
    ).toBeInTheDocument();
  });

  it('notices the link was opened in another tab when the student comes back', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    renderApp('/check-email');
    await screen.findByRole('button', { name: "I've confirmed my email" });

    await verifyEmail(lastVerificationToken());
    act(() => window.dispatchEvent(new Event('focus')));

    // Several mock calls (session check, schools, onboarding answers) run before the first
    // onboarding screen; on a busy machine that can take longer than the default 1 s.
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Which school are you starting at?' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
  });

  it('lets the student log out and use a different account', async () => {
    await signUp({ email: EMAIL, password: 'abcd1234' });
    const user = userEvent.setup();
    renderApp('/check-email');

    await user.click(
      await screen.findByRole('button', { name: 'Log out and use a different account' }),
    );

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('sends the student back to sign up when no email is known', () => {
    renderApp('/check-email');

    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });
});
