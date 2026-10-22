import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

// #10: the backend sends the student back to /login or /signup with ?google_error=<code>.
export const GOOGLE_ERROR_MESSAGES = {
  cancelled: 'Google sign-in was cancelled.',
  unverified: "Your Google account's email isn't verified, so we can't use it.",
  conflict: 'That email is already linked to a different Google account.',
  unavailable: "Google sign-in isn't available right now. Use your email instead.",
  failed: "We couldn't sign you in with Google. Please try again.",
};

function GoogleLogo() {
  return (
    <svg className="button__icon" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/**
 * "Continue with Google" on Sign up and Sign in (#10, wireframe pages 3 and 5). The real API
 * leaves the app for Google and comes back through the backend, which lands a new account on
 * onboarding and everyone else on the checklist. The mock signs in straight away.
 */
export default function GoogleButton({ origin, rememberMe = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { continueWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const errorCode = searchParams.get('google_error');
  const message =
    error || (errorCode ? GOOGLE_ERROR_MESSAGES[errorCode] ?? GOOGLE_ERROR_MESSAGES.failed : '');

  async function handleClick() {
    setBusy(true);
    setError('');
    try {
      const { isNew } = await continueWithGoogle({ origin, rememberMe });
      navigate(isNew ? '/onboarding' : location.state?.from ?? '/checklist', { replace: true });
    } catch (caught) {
      setError(GOOGLE_ERROR_MESSAGES[caught?.code] ?? GOOGLE_ERROR_MESSAGES.failed);
      setBusy(false);
    }
  }

  return (
    <>
      {message && (
        <p className="alert alert--error" role="alert">
          {message}
        </p>
      )}
      <button
        type="button"
        className="button button--secondary button--google"
        onClick={handleClick}
        disabled={busy}
      >
        <GoogleLogo />
        {busy ? 'Connecting to Google…' : 'Continue with Google'}
      </button>
    </>
  );
}
