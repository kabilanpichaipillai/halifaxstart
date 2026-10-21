import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import { useResendVerification } from '../hooks/useResendVerification';
import { readPendingVerificationEmail } from '../utils/storage';

// Wireframe page 4 shows the cooldown as "Resend email (0:42)".
function formatCountdown(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function CheckEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const email = location.state?.email ?? readPendingVerificationEmail();
  const { remaining, status, resend, disabled } = useResendVerification(email);

  if (!email) return <Navigate to="/signup" replace />;

  return (
    <GuestLayout>
      <h1 className="guest__title">Check your email</h1>
      <p className="guest__subtitle">
        We sent a link to <strong className="email">{email}</strong>. Open it to confirm your
        email. The link works once and expires in 24 hours.
      </p>

      <div className="guest__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={resend}
          disabled={disabled}
        >
          {remaining > 0 ? `Resend email (${formatCountdown(remaining)})` : 'Resend email'}
        </button>
        <button
          type="button"
          className="button button--primary"
          onClick={() => navigate('/onboarding')}
        >
          Continue for now
        </button>
        <p
          className={status ? `alert alert--${status.type}` : 'visually-hidden'}
          role="status"
          aria-live="polite"
        >
          {status?.text}
        </p>
      </div>
    </GuestLayout>
  );
}
