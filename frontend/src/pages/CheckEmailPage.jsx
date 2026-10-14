import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { authApi, RESEND_COOLDOWN_SECONDS } from '../api';
import { useCooldown } from '../hooks/useCooldown';
import { readPendingVerificationEmail } from '../utils/storage';

export default function CheckEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const email = location.state?.email ?? readPendingVerificationEmail();
  const { remaining, start } = useCooldown(`hfx.resendCooldownEndsAt.${email}`);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  if (!email) return <Navigate to="/signup" replace />;

  async function handleResend() {
    setSending(true);
    setStatus(null);
    try {
      await authApi.resendVerification(email);
      start(RESEND_COOLDOWN_SECONDS);
      setStatus({ type: 'success', text: 'We sent another verification email.' });
    } catch (error) {
      if (error?.status === 429) {
        start(error.retryAfter || RESEND_COOLDOWN_SECONDS);
        setStatus({ type: 'error', text: 'Please wait before requesting another email.' });
      } else {
        setStatus({ type: 'error', text: "We couldn't resend the email. Please try again." });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="screen">
      <div className="screen__top-bar">
        <Link className="back-link" to="/signup">
          ← Back
        </Link>
      </div>
      <h1 className="screen__title">Check your email</h1>

      <div className="screen__body">
        <p className="screen__text">
          We sent a verification link to <strong className="email">{email}</strong>.
        </p>
        <p className="screen__text screen__text--muted">
          The link works once and expires in 24 hours. You can start using HfxStart now, but we can
          only send you reminder emails after you verify.
        </p>

        <div className="screen__actions">
          <p
            className={status ? `alert alert--${status.type}` : 'visually-hidden'}
            role="status"
            aria-live="polite"
          >
            {status?.text}
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => navigate('/onboarding')}
          >
            Continue
          </button>
          <button
            type="button"
            className="link-button"
            onClick={handleResend}
            disabled={sending || remaining > 0}
          >
            {remaining > 0 ? `Resend email (${remaining}s)` : 'Resend email'}
          </button>
        </div>
      </div>
    </main>
  );
}
