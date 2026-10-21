import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail, validateSignUp } from '../validation/signup';
import { savePendingVerificationEmail } from '../utils/storage';

const INITIAL_VALUES = { email: '', password: '', confirmPassword: '' };

function submitErrorMessage(error) {
  // #5/#6: an already-registered email gets the same generic message as bad credentials.
  if (error?.status === 409 || error?.status === 422) return MESSAGES.invalidCredentials;
  if (error?.status === 429) return 'Too many attempts. Please wait a minute and try again.';
  return 'Something went wrong. Please try again.';
}

export default function SignUpPage() {
  const navigate = useNavigate();
  const { user, signUp } = useAuth();
  const [values, setValues] = useState(INITIAL_VALUES);
  const [touched, setTouched] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const errors = validateSignUp(values);
  const isValid = Object.keys(errors).length === 0;
  const visibleError = (field) => (touched[field] ? errors[field] : undefined);

  // Already signed in (and not mid sign-up, which navigates to "Check your email" itself).
  if (user && !submitting) return <Navigate to="/checklist" replace />;

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    if (name === 'email') setSubmitError('');
  }

  function handleBlur(event) {
    const { name } = event.target;
    setTouched((current) => ({ ...current, [name]: true }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setTouched({ email: true, password: true, confirmPassword: true });
    if (!isValid || submitting) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      const { email } = await signUp({
        email: normalizeEmail(values.email),
        password: values.password,
      });
      savePendingVerificationEmail(email);
      navigate('/check-email', { state: { email } });
    } catch (error) {
      setSubmitError(submitErrorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <main className="screen">
      <h1 className="screen__title">Create your account</h1>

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
          value={values.email}
          onChange={handleChange}
          onBlur={handleBlur}
          error={visibleError('email')}
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          placeholder="At least 8 characters"
          autoComplete="new-password"
          hint="Use at least 8 characters with a letter and a number."
          value={values.password}
          onChange={handleChange}
          onBlur={handleBlur}
          error={visibleError('password')}
        />
        <TextField
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          label="Confirm password"
          placeholder="Re-enter password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={handleChange}
          onBlur={handleBlur}
          error={visibleError('confirmPassword')}
        />

        <div className="screen__actions">
          {submitError && (
            <p className="alert alert--error" role="alert">
              {submitError}
            </p>
          )}
          <button type="submit" className="button button--primary" disabled={!isValid || submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => navigate('/auth/google')}
          >
            Continue with Google
          </button>
          <p className="screen__footer-text">
            Already have an account?{' '}
            <Link className="link" to="/login">
              Log in
            </Link>
          </p>
        </div>
      </form>
    </main>
  );
}
