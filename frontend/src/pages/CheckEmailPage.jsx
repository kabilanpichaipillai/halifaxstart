import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useResendVerification } from '../hooks/useResendVerification';
import { readPendingVerificationEmail } from '../utils/storage';

export default function CheckEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const email = location.state?.email ?? readPendingVerificationEmail();
  const { remaining, status, resend, disabled } = useResendVerification(email);

  if (!email) return <Navigate to="/signup" replace />;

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
          <button type="button" className="link-button" onClick={resend} disabled={disabled}>
            {remaining > 0 ? `Resend email (${remaining}s)` : 'Resend email'}
          </button>
        </div>
      </div>
    </main>
  );
}
