import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import GuestLayout from '../components/GuestLayout';
import { useResendVerification } from '../hooks/useResendVerification';
import { readPendingVerificationEmail } from '../utils/storage';
import { SECONDS_PER_MINUTE } from '../utils/time';

// Wireframe page 4 shows the cooldown as "Resend email (0:42)".
function formatCountdown(seconds) {
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`;
}

/**
 * After an email or Google sign-up the student stays here until they open the activation link in
 * their inbox: every other screen except Emergency sends an unactivated account back here.
 */
export default function CheckEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshUser, logOut } = useAuth();
  const email = user?.email ?? location.state?.email ?? readPendingVerificationEmail();
  const { remaining, status, resend, disabled } = useResendVerification(email);
  const [checking, setChecking] = useState(false);
  const [checkStatus, setCheckStatus] = useState(null);
  const waiting = Boolean(user) && !user.isVerified;
  const shownStatus = checkStatus ?? status;

  // The link is usually opened in another tab or on a phone, so look again when the student
  // comes back to this one.
  useEffect(() => {
    if (!waiting) return undefined;
    function recheck() {
      if (document.visibilityState === 'visible') refreshUser().catch(() => {});
    }
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [waiting, refreshUser]);

  if (user?.isVerified) return <Navigate to="/onboarding" replace />;
  if (!email) return <Navigate to="/signup" replace />;

  async function handleConfirmed() {
    setChecking(true);
    setCheckStatus(null);
    try {
      const current = await refreshUser();
      if (current && !current.isVerified) {
        setCheckStatus({
          type: 'error',
          text: "Your email isn't confirmed yet. Open the link we sent you, then try again.",
        });
      }
    } catch {
      setCheckStatus({ type: 'error', text: "We couldn't check right now. Please try again." });
    } finally {
      setChecking(false);
    }
  }

  async function handleLogOut() {
    await logOut();
    navigate('/login', { replace: true });
  }

  return (
    <GuestLayout>
      <h1 className="guest__title">Check your email</h1>
      <p className="guest__subtitle">
        We sent an activation link to <strong className="email">{email}</strong>. Open it to
        activate your account before you continue. The link works once and expires in 24 hours.
      </p>

      <div className="guest__actions">
        {waiting ? (
          <button
            type="button"
            className="button button--primary"
            onClick={handleConfirmed}
            disabled={checking}
          >
            {checking ? 'Checking…' : "I've confirmed my email"}
          </button>
        ) : (
          <Link className="button button--primary button--link" to="/login">
            Sign in
          </Link>
        )}
        <button
          type="button"
          className="button button--secondary"
          onClick={resend}
          disabled={disabled}
        >
          {remaining > 0 ? `Resend email (${formatCountdown(remaining)})` : 'Resend email'}
        </button>
        <p
          className={shownStatus ? `alert alert--${shownStatus.type}` : 'visually-hidden'}
          role="status"
          aria-live="polite"
        >
          {shownStatus?.text}
        </p>
        {waiting && (
          <button type="button" className="link-button" onClick={handleLogOut}>
            Log out and use a different account
          </button>
        )}
      </div>
    </GuestLayout>
  );
}
