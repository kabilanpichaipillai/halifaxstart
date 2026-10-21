import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail, validateSignUp } from '../validation/signup';
import { savePendingVerificationEmail } from '../utils/storage';

const INITIAL_VALUES = { email: '', password: '', confirmPassword: '' };

function submitErrorMessage(error) {
  if (error?.status === 422) return MESSAGES.invalidCredentials;
  if (error?.status === 429) return 'Too many attempts. Please wait a minute and try again.';
  return 'Something went wrong. Please try again.';
}

export default function SignUpPage() {
  const navigate = useNavigate();
  const { user, signUp } = useAuth();
  const [values, setValues] = useState(INITIAL_VALUES);
  const [touched, setTouched] = useState({});
  // #6: an already-registered email gets "That email can't be used." under the field, which
  // never says whether an account exists.
  const [emailUnavailable, setEmailUnavailable] = useState(false);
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
    if (name === 'email') {
      setEmailUnavailable(false);
      setSubmitError('');
    }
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
      if (error?.status === 409) setEmailUnavailable(true);
      else setSubmitError(submitErrorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <GuestLayout
      headerAside={
        <>
          Already have an account?{' '}
          <Link className="link" to="/login">
            Sign in
          </Link>
        </>
      }
    >
      <h1 className="guest__title">Create your account</h1>
      <p className="guest__subtitle">For students starting out in Halifax.</p>

      <button
        type="button"
        className="button button--secondary"
        onClick={() => navigate('/auth/google')}
      >
        Continue with Google
      </button>
      <p className="divider" aria-hidden="true">
        or
      </p>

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
          value={values.email}
          onChange={handleChange}
          onBlur={handleBlur}
          error={emailUnavailable ? MESSAGES.emailUnavailable : visibleError('email')}
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number."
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
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={handleChange}
          onBlur={handleBlur}
          error={visibleError('confirmPassword')}
        />

        <div className="guest__actions">
          {submitError && (
            <p className="alert alert--error" role="alert">
              {submitError}
            </p>
          )}
          <button type="submit" className="button button--primary" disabled={!isValid || submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </div>
      </form>
    </GuestLayout>
  );
}
