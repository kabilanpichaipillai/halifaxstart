import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../api';
import GoogleButton from '../components/GoogleButton';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { useAuth } from '../auth/AuthContext';
import { MESSAGES, normalizeEmail, validateSignUp } from '../validation/signup';
import { savePendingVerificationEmail } from '../utils/storage';
import { BAD_REQUEST, CONFLICT, TOO_MANY_REQUESTS, UNPROCESSABLE } from '../api/statusCodes';

const INITIAL_VALUES = { email: '', password: '', confirmPassword: '' };

function submitErrorMessage(error) {
  if (error?.status === UNPROCESSABLE) return MESSAGES.invalidCredentials;
  if (error?.status === BAD_REQUEST) {
    return 'This invitation link no longer works. Ask the organisation to send you a new one.';
  }
  if (error?.status === TOO_MANY_REQUESTS) return 'Too many attempts. Please wait a minute and try again.';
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
  // #114: /signup?invite=... comes from an organisation's invite email. The link is checked on
  // load so the page can say who invited the student and fill in the email the link is for.
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const [invite, setInvite] = useState(null);
  const [inviteStatus, setInviteStatus] = useState(inviteToken ? 'checking' : 'none');

  useEffect(() => {
    if (!inviteToken) return undefined;
    let cancelled = false;
    authApi
      .checkInvite(inviteToken)
      .then((data) => {
        if (cancelled) return;
        setInvite(data);
        setValues((current) => ({ ...current, email: data.email }));
        setInviteStatus('ok');
      })
      .catch(() => {
        if (!cancelled) setInviteStatus('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  const errors = validateSignUp(values);
  const isValid = Object.keys(errors).length === 0;
  const visibleError = (field) => (touched[field] ? errors[field] : undefined);

  // Already signed in (and not mid sign-up, which navigates to "Check your email" itself).
  if (user && !submitting) return <Navigate to="/checklist" replace />;

  function handleChange(event) {
    const { name, value } = event.target;
    // The invite is for one email, so the field stays as the link set it.
    if (invite && name === 'email') return;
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
        confirmPassword: values.confirmPassword,
        invite: invite ? inviteToken : undefined,
      });
      savePendingVerificationEmail(email);
      navigate('/check-email', { state: { email } });
    } catch (error) {
      if (error?.status === CONFLICT) setEmailUnavailable(true);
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
      {inviteStatus === 'checking' && <p role="status">Checking your invitation…</p>}

      {inviteStatus === 'invalid' && (
        <>
          <h1 className="guest__title">This invitation link doesn&apos;t work</h1>
          <p className="guest__subtitle">
            It may have expired or already been used. Ask the organisation to send you a new one.
          </p>
          <Link className="link" to="/signup">
            Create a regular account
          </Link>
        </>
      )}

      {(inviteStatus === 'none' || inviteStatus === 'ok') && (
        <>
          <h1 className="guest__title">Create your account</h1>
          <p className="guest__subtitle">
            {invite ? (
              <>
                You&apos;ve been invited to join <strong>{invite.organisation_name}</strong>. Create
                your account to get your Org badge.
              </>
            ) : (
              'For students starting out in Halifax.'
            )}
          </p>

          {/* Google sign-up doesn't take invites yet, so an invited student uses the form. */}
          {!invite && (
            <>
              <GoogleButton origin="signup" />
              <p className="divider" aria-hidden="true">
                or
              </p>
            </>
          )}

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
              readOnly={Boolean(invite)}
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
        </>
      )}
    </GuestLayout>
  );
}
