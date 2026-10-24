import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

/** Target of the link in the verification email: /verify-email?token=... (24 h, single use). */
export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { user, verifyEmail } = useAuth();
  const [state, setState] = useState(token ? 'verifying' : 'failed');
  const requested = useRef(false);

  useEffect(() => {
    // Links are single use, so never send the token twice (StrictMode runs effects twice in dev).
    if (!token || requested.current) return;
    requested.current = true;
    verifyEmail(token)
      .then(() => setState('verified'))
      .catch(() => setState('failed'));
  }, [token, verifyEmail]);

  // Signed in and still not activated (e.g. an old link): back to "Check your email" for a new one.
  let continueTo = '/login';
  let continueLabel = 'Sign in';
  if (user && !user.isVerified) {
    continueTo = '/check-email';
    continueLabel = 'Get a new link';
  } else if (user && state === 'verified') {
    continueTo = '/onboarding';
    continueLabel = 'Set up my checklist';
  } else if (user) {
    continueTo = '/checklist';
    continueLabel = 'Go to my checklist';
  }

  return (
    <main className="screen">
      {state === 'verifying' && (
        <>
          <h1 className="screen__title">Verifying your email…</h1>
          <p className="screen__text screen__text--muted" role="status">
            This only takes a moment.
          </p>
        </>
      )}

      {state === 'verified' && (
        <>
          <h1 className="screen__title">Email verified</h1>
          <div className="screen__body">
            <p className="screen__text">
              Thanks! Your account is active, so you can now use HfxStart and get reminder emails
              before your deadlines.
            </p>
            <div className="screen__actions">
              <Link className="button button--primary button--link" to={continueTo}>
                {continueLabel}
              </Link>
            </div>
          </div>
        </>
      )}

      {state === 'failed' && (
        <>
          <h1 className="screen__title">This link doesn&apos;t work</h1>
          <div className="screen__body">
            <p className="screen__text">
              Verification links work once and expire after 24 hours. Sign in and use{' '}
              <strong>Resend email</strong> on the &ldquo;Check your email&rdquo; screen to get a
              new one.
            </p>
            <div className="screen__actions">
              <Link className="button button--primary button--link" to={continueTo}>
                {continueLabel}
              </Link>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
