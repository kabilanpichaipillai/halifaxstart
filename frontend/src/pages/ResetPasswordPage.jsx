import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { authApi } from '../api';
import { useAuth } from '../auth/AuthContext';
import { validateNewPassword } from '../validation/signup';
import { BAD_REQUEST, UNPROCESSABLE } from '../api/statusCodes';

const INITIAL_VALUES = { password: '', confirmPassword: '' };
const ALL_TOUCHED = { password: true, confirmPassword: true };

// 'checking' | 'valid' | 'invalid' (expired, used or no token) | 'error' (the check itself failed).
function useResetLink(token) {
  const [linkState, setLinkState] = useState(token ? 'checking' : 'invalid');

  useEffect(() => {
    if (!token) return undefined;
    // The check doesn't use the link up, so running twice (StrictMode in dev) is harmless.
    let cancelled = false;
    authApi
      .checkResetToken(token)
      .then(() => !cancelled && setLinkState('valid'))
      .catch((error) => {
        if (cancelled) return;
        setLinkState(error?.status === BAD_REQUEST ? 'invalid' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return [linkState, setLinkState];
}

/** What the page shows instead of the form while the link is checked, or when it can't be used. */
function LinkProblem({ linkState }) {
  if (linkState === 'checking') {
    return (
      <GuestLayout>
        <p className="screen__text screen__text--muted" role="status">
          Checking your link…
        </p>
      </GuestLayout>
    );
  }
  if (linkState === 'invalid') {
    return (
      <GuestLayout>
        <h1 className="guest__title">This link no longer works</h1>
        <p className="guest__subtitle">
          Reset links work once and expire after 1 hour. Ask for a new one and use the latest email we send.
        </p>
        <div className="guest__actions">
          <Link className="button button--primary button--link" to="/forgot-password">
            Forgot password
          </Link>
        </div>
      </GuestLayout>
    );
  }
  return (
    <GuestLayout>
      <h1 className="guest__title">Choose a new password</h1>
      <p className="alert alert--error" role="alert">
        We couldn’t check your link. Check your connection and reload the page.
      </p>
    </GuestLayout>
  );
}

function NewPasswordForm({ values, errorFor, onChange, onBlur, onSubmit, submitError, disabled, submitting }) {
  return (
    <form onSubmit={onSubmit} noValidate>
      <TextField
        id="password"
        name="password"
        type="password"
        label="New password"
        autoComplete="new-password"
        hint="At least 8 characters, with a letter and a number."
        value={values.password}
        onChange={onChange}
        onBlur={onBlur}
        error={errorFor('password')}
      />
      <TextField
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        label="Confirm new password"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={onChange}
        onBlur={onBlur}
        error={errorFor('confirmPassword')}
      />

      <div className="guest__actions">
        {submitError && (
          <p className="alert alert--error" role="alert">
            {submitError}
          </p>
        )}
        <button type="submit" className="button button--primary" disabled={disabled}>
          {submitting ? 'Saving…' : 'Save and sign in'}
        </button>
      </div>
    </form>
  );
}

/**
 * Target of the link in the reset email: /reset-password?token=... (#9: 1 hour, single use).
 * The link is checked before the form shows, so an expired or used one never gets that far.
 */
export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { resetPassword } = useAuth();
  const [linkState, setLinkState] = useResetLink(token);
  const [values, setValues] = useState(INITIAL_VALUES);
  const [touched, setTouched] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const errors = validateNewPassword(values);
  const isValid = Object.keys(errors).length === 0;
  const visibleError = (field) => (touched[field] ? errors[field] : undefined);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  function handleBlur(event) {
    const { name } = event.target;
    setTouched((current) => ({ ...current, [name]: true }));
  }

  function onResetFailed(error) {
    // The link expired (or was used in another tab) while the form was open.
    if (error?.status === BAD_REQUEST) setLinkState('invalid');
    else if (error?.status === UNPROCESSABLE) setTouched(ALL_TOUCHED);
    else setSubmitError('Something went wrong. Please try again.');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setTouched(ALL_TOUCHED);
    if (!isValid || submitting) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      await resetPassword({ token, password: values.password });
      navigate('/checklist', { replace: true });
    } catch (error) {
      onResetFailed(error);
      setSubmitting(false);
    }
  }

  if (linkState !== 'valid') return <LinkProblem linkState={linkState} />;

  return (
    // Wireframe page 7: no link in the top bar, the two password fields, then "Save and sign in".
    <GuestLayout>
      <h1 className="guest__title">Choose a new password</h1>
      <NewPasswordForm
        values={values}
        errorFor={visibleError}
        onChange={handleChange}
        onBlur={handleBlur}
        onSubmit={handleSubmit}
        submitError={submitError}
        disabled={!isValid || submitting}
        submitting={submitting}
      />
    </GuestLayout>
  );
}
