import { useState } from 'react';
import { authApi, RESEND_COOLDOWN_SECONDS } from '../api';
import { useCooldown } from './useCooldown';
import { TOO_MANY_REQUESTS } from '../api/statusCodes';

/**
 * Resend the verification email with the 60 s cooldown (#6). The cooldown key is per email, so the
 * "Check your email" screen and the "Verify your email" banner share it.
 */
export function useResendVerification(email) {
  const { remaining, start } = useCooldown(`hfx.resendCooldownEndsAt.${email}`);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  async function resend() {
    setSending(true);
    setStatus(null);
    try {
      await authApi.resendVerification(email);
      start(RESEND_COOLDOWN_SECONDS);
      setStatus({ type: 'success', text: 'We sent another verification email.' });
    } catch (error) {
      if (error?.status === TOO_MANY_REQUESTS) {
        start(error.retryAfter || RESEND_COOLDOWN_SECONDS);
        setStatus({ type: 'error', text: 'Please wait before requesting another email.' });
      } else {
        setStatus({ type: 'error', text: "We couldn't resend the email. Please try again." });
      }
    } finally {
      setSending(false);
    }
  }

  return { remaining, sending, status, resend, disabled: sending || remaining > 0 };
}
