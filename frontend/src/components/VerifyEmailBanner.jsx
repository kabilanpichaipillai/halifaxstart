import { useAuth } from '../auth/AuthContext';
import { useResendVerification } from '../hooks/useResendVerification';

/** #5/#6 (wireframe F): stays at the top of the app until the student verifies their email. */
export default function VerifyEmailBanner() {
  const { user } = useAuth();
  const { remaining, status, resend, disabled } = useResendVerification(user?.email);

  if (!user || user.isVerified) return null;

  return (
    <div className="banner" role="region" aria-label="Verify your email">
      <p className="banner__text">Please verify your email to start using HfxStart.</p>
      <p className="banner__status" aria-live="polite">
        {status?.text}
      </p>
      <button type="button" className="banner__button" onClick={resend} disabled={disabled}>
        {remaining > 0 ? `Resend email (${remaining}s)` : 'Resend email'}
      </button>
    </div>
  );
}
