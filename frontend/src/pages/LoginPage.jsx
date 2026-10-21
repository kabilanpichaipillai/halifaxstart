import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail } from '../validation/signup';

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

  const canSubmit = email.trim() !== '' && password !== '' && !submitting;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      // On success the GuestOnly route guard moves the student into the app.
      await logIn({ email: normalizeEmail(email), password, rememberMe });
    } catch (error) {
      setSubmitError(submitErrorMessage(error));
      setPassword('');
      setSubmitting(false);
    }
  }

  return (
    <main className="screen">
      <h1 className="screen__title">Log in</h1>

      <form className="screen__body" onSubmit={handleSubmit} noValidate>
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
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          placeholder="Password"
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

        <div className="screen__actions">
          {submitError && (
            <p className="alert alert--error" role="alert">
              {submitError}
            </p>
          )}
          <button type="submit" className="button button--primary" disabled={!canSubmit}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => navigate('/auth/google')}
          >
            Continue with Google
          </button>
          <p className="screen__footer-text">
            New here?{' '}
            <Link className="link" to="/signup">
              Sign up
            </Link>
          </p>
        </div>
      </form>
    </main>
  );
}
