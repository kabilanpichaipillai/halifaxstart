import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail } from '../validation/signup';

// #5: 10 failures in 15 minutes lock the email for 15 minutes (used if the server sends no Retry-After).
const LOCKOUT_SECONDS = 15 * 60;

function submitErrorMessage(error) {
  // #5: one generic message for any bad credentials; never say whether the email or password was wrong.
  if (error?.status === 401 || error?.status === 422) return MESSAGES.invalidCredentials;
  if (error?.status === 429) return MESSAGES.tooManyAttempts;
  return 'Something went wrong. Please try again.';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { logIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Wireframe page 5: Sign in stays disabled for the locked email until the lockout ends.
  const [lockedEmail, setLockedEmail] = useState('');
  const lockTimer = useRef();

  useEffect(() => () => clearTimeout(lockTimer.current), []);

  const lockedOut = lockedEmail !== '' && normalizeEmail(email) === lockedEmail;
  const canSubmit = email.trim() !== '' && password !== '' && !submitting && !lockedOut;

  function handleEmailChange(event) {
    setEmail(event.target.value);
    setSubmitError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;

    const normalized = normalizeEmail(email);
    setSubmitting(true);
    setSubmitError('');
    try {
      // On success the GuestOnly route guard moves the student into the app.
      await logIn({ email: normalized, password, rememberMe });
    } catch (error) {
      if (error?.status === 429) {
        setLockedEmail(normalized);
        clearTimeout(lockTimer.current);
        lockTimer.current = setTimeout(
          () => setLockedEmail(''),
          (error.retryAfter || LOCKOUT_SECONDS) * 1000,
        );
      }
      setSubmitError(submitErrorMessage(error));
      setPassword('');
      setSubmitting(false);
    }
  }

  return (
    <GuestLayout
      headerAside={
        <>
          New here?{' '}
          <Link className="link" to="/signup">
            Create an account
          </Link>
        </>
      }
    >
      <h1 className="guest__title">Sign in</h1>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          id="email"
          name="email"
          type="email"
          label="Email"
          placeholder="you@example.com"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          value={email}
          onChange={handleEmailChange}
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <div className="login-options">
          <label className="checkbox" htmlFor="rememberMe">
            <input
              id="rememberMe"
              name="rememberMe"
              type="checkbox"
              className="checkbox__input"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            Remember me
          </label>
          <Link className="link login-options__forgot" to="/forgot-password">
            Forgot password?
          </Link>
        </div>

        <div className="guest__actions">
          {submitError && (
            <p className="alert alert--error" role="alert">
              {submitError}
            </p>
          )}
          <button type="submit" className="button button--primary" disabled={!canSubmit}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      </form>

      <p className="divider" aria-hidden="true">
        or
      </p>
      <button
        type="button"
        className="button button--secondary"
        onClick={() => navigate('/auth/google')}
      >
        Continue with Google
      </button>
    </GuestLayout>
  );
}
