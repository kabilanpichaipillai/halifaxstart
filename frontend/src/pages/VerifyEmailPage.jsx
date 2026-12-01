import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import Loader from '../components/Loader';
import { useAuth } from '../auth/AuthContext';

// Where Continue goes. Signed in and still not activated (e.g. an old link): back to "Check your
// email" for a new one; activated just now: onboarding; already activated: the checklist.
function continueLink(user, state) {
  if (!user) return { to: '/login', label: 'Sign in' };
  if (!user.isVerified) return { to: '/check-email', label: 'Get a new link' };
  return state === 'verified'
    ? { to: '/onboarding', label: 'Set up my checklist' }
    : { to: '/checklist', label: 'Go to my checklist' };
}

function Verifying() {
  return (
    <>
      <h1 className="guest__title">Verifying your email…</h1>
      <Loader label="This only takes a moment." />
    </>
  );
}

function Verified({ action }) {
  return (
    <>
      <h1 className="guest__title">Email verified</h1>
      <p className="guest__subtitle">
        Thanks! Your account is active, so you can now use HfxStart and get reminder emails
        before your deadlines.
      </p>
      {action}
    </>
  );
}

function Failed({ action }) {
  return (
    <>
      <h1 className="guest__title">This link doesn&apos;t work</h1>
      <p className="guest__subtitle">
        Verification links work once and expire after 24 hours. Sign in and use{' '}
        <strong>Resend email</strong> on the &ldquo;Check your email&rdquo; screen to get a new
        one.
      </p>
      {action}
    </>
  );
}

const VIEWS = { verifying: Verifying, verified: Verified, failed: Failed };

/**
 * Target of the link in the verification email: /verify-email?token=... (24 h, single use).
 * #165: the signed-out web layout (logo bar, centred card) like Sign in and Check your email.
 */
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

  const { to, label } = continueLink(user, state);
  const action = (
    <div className="guest__actions">
      <Link className="button button--primary button--link" to={to}>
        {label}
      </Link>
    </div>
  );
  const View = VIEWS[state];

  return (
    <GuestLayout>
      <View action={action} />
    </GuestLayout>
  );
}
