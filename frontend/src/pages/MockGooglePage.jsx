import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MOCK_GOOGLE_ACCOUNTS } from '../api';
import { useAuth } from '../auth/AuthContext';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { isValidEmail, normalizeEmail } from '../validation/signup';

// After Google: an account that isn't activated waits on "Check your email"; then a new account
// starts onboarding and a returning one lands on the checklist.
function nextPage(user, isNew) {
  if (!user.isVerified) return '/check-email';
  return isNew ? '/onboarding' : '/checklist';
}

function AccountList({ busy, onChoose }) {
  return (
    <ul className="google-accounts">
      {MOCK_GOOGLE_ACCOUNTS.map((account) => (
        <li key={account.email}>
          <button type="button" className="google-account" onClick={() => onChoose(account.email)} disabled={busy}>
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
  );
}

// "Use another account": an email typed in, as if it were a Google account.
function OtherAccount({ busy, onChoose }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    onChoose(normalizeEmail(email));
  }

  if (!open) {
    return (
      <button type="button" className="button button--secondary" onClick={() => setOpen(true)} disabled={busy}>
        Use another account
      </button>
    );
  }
  return (
    <form onSubmit={handleSubmit} noValidate>
      <TextField
        id="googleEmail"
        name="googleEmail"
        type="email"
        label="Google account email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="email"
        value={email}
        error={error}
        onChange={(event) => {
          setEmail(event.target.value);
          setError('');
        }}
      />
      <button type="submit" className="button button--primary" disabled={busy}>
        Continue
      </button>
    </form>
  );
}

function DemoActions({ busy, onBack }) {
  return (
    <div className="guest__actions">
      <button type="button" className="button button--secondary" onClick={() => onBack()} disabled={busy}>
        Cancel
      </button>
      <button type="button" className="link-button" onClick={() => onBack('failed')} disabled={busy}>
        Simulate a Google error
      </button>
    </div>
  );
}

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

  function backToOrigin(errorCode) {
    navigate(errorCode ? `/${origin}?google_error=${errorCode}` : `/${origin}`, { replace: true });
  }

  async function choose(email) {
    setBusy(true);
    try {
      const { user, isNew } = await finishGoogleSignIn({ email, rememberMe });
      navigate(nextPage(user, isNew), { replace: true });
    } catch {
      backToOrigin('failed');
    }
  }

  return (
    <GuestLayout headerAside="Google (demo)">
      <h1 className="guest__title">Choose an account</h1>
      <p className="guest__subtitle">to continue to HfxStart</p>
      <p className="alert alert--warning">
        Demo mode: this screen stands in for Google while the app uses the mock API.
      </p>

      <AccountList busy={busy} onChoose={choose} />
      <OtherAccount busy={busy} onChoose={choose} />
      <DemoActions busy={busy} onBack={backToOrigin} />
    </GuestLayout>
  );
}
