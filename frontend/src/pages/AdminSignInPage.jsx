import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail } from '../validation/signup';

// Same lockout and generic error as the student sign-in (wireframe #4).
const LOCKOUT_SECONDS = 15 * 60;

function submitErrorMessage(error) {
  if (error?.status === 401 || error?.status === 422) return MESSAGES.invalidCredentials;
  if (error?.status === 429) return MESSAGES.tooManyAttempts;
  return 'Something went wrong. Please try again.';
}

export default function AdminSignInPage() {
  const navigate = useNavigate();
  const { adminLogIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lockedEmail, setLockedEmail] = useState('');
  const lockTimer = useRef();

  useEffect(() => () => clearTimeout(lockTimer.current), []);

  const lockedOut = lockedEmail !== '' && normalizeEmail(email) === lockedEmail;
  const canSubmit = email.trim() !== '' && password !== '' && !submitting && !lockedOut;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;

    const normalized = normalizeEmail(email);
    setSubmitting(true);
    setSubmitError('');
    try {
      await adminLogIn({ email: normalized, password, rememberMe: false });
      navigate('/admin/schools', { replace: true });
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
    <GuestLayout>
      <h1 className="guest__title">Admin sign in</h1>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          id="email"
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setSubmitError('');
          }}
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
    </GuestLayout>
  );
}