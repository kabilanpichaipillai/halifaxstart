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

  const continueTo = user ? '/checklist' : '/login';
  const continueLabel = user ? 'Go to my checklist' : 'Sign in';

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
              Thanks! We can now send you reminder emails before your deadlines.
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
              Verification links work once and expire after 24 hours. Use <strong>Resend</strong>{' '}
              in the banner at the top of the app to get a new one.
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
