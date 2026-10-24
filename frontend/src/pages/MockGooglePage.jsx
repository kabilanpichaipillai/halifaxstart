import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MOCK_GOOGLE_ACCOUNTS } from '../api/mockAuthApi';
import { useAuth } from '../auth/AuthContext';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { isValidEmail, normalizeEmail } from '../validation/signup';

/**
 * #10, mock API only: stands in for Google's "Choose an account" screen and the backend callback,
 * so the mock flow matches the real one. Picking an account signs in; an account that isn't
 * activated yet waits on "Check your email", then a new account starts onboarding and a returning
 * one lands on the checklist (AC3–AC5). Cancel goes back to the page the
 * student came from without an error or a session (AC6); "Simulate an error" exercises AC7.
 */
export default function MockGooglePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { finishGoogleSignIn } = useAuth();
  const origin = searchParams.get('origin') === 'signup' ? 'signup' : 'login';
  const rememberMe = searchParams.get('remember_me') === 'true';
  const [busy, setBusy] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherEmail, setOtherEmail] = useState('');
  const [otherError, setOtherError] = useState('');

  function backToOrigin(errorCode) {
    navigate(errorCode ? `/${origin}?google_error=${errorCode}` : `/${origin}`, { replace: true });
  }

  async function choose(email) {
    setBusy(true);
    try {
      const { user, isNew } = await finishGoogleSignIn({ email, rememberMe });
      const target = !user.isVerified ? '/check-email' : isNew ? '/onboarding' : '/checklist';
      navigate(target, { replace: true });
    } catch {
      backToOrigin('failed');
    }
  }

  function handleOtherSubmit(event) {
    event.preventDefault();
    if (!isValidEmail(otherEmail)) {
      setOtherError('Enter a valid email address.');
      return;
    }
    choose(normalizeEmail(otherEmail));
  }

  return (
    <GuestLayout headerAside="Google (demo)">
      <h1 className="guest__title">Choose an account</h1>
      <p className="guest__subtitle">to continue to HfxStart</p>
      <p className="alert alert--warning">
        Demo mode: this screen stands in for Google while the app uses the mock API.
      </p>

      <ul className="google-accounts">
        {MOCK_GOOGLE_ACCOUNTS.map((account) => (
          <li key={account.email}>
            <button
              type="button"
              className="google-account"
              onClick={() => choose(account.email)}
              disabled={busy}
            >
              <span className="google-account__avatar" aria-hidden="true">
                {account.name[0]}
              </span>
              <span className="google-account__text">
                <span className="google-account__name">{account.name}</span>
                <span className="google-account__email">{account.email}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {otherOpen ? (
        <form onSubmit={handleOtherSubmit} noValidate>
          <TextField
            id="googleEmail"
            name="googleEmail"
            type="email"
            label="Google account email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            value={otherEmail}
            error={otherError}
            onChange={(event) => {
              setOtherEmail(event.target.value);
              setOtherError('');
            }}
          />
          <button type="submit" className="button button--primary" disabled={busy}>
            Continue
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setOtherOpen(true)}
          disabled={busy}
        >
          Use another account
        </button>
      )}

      <div className="guest__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => backToOrigin()}
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="button"
          className="link-button"
          onClick={() => backToOrigin('failed')}
          disabled={busy}
        >
          Simulate a Google error
        </button>
      </div>
    </GuestLayout>
  );
}
