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

const MESSAGE_FOR_STATUS = {
  [UNPROCESSABLE]: MESSAGES.invalidCredentials,
  [BAD_REQUEST]: 'This invitation link no longer works. Ask the organisation to send you a new one.',
  [TOO_MANY_REQUESTS]: 'Too many attempts. Please wait a minute and try again.',
};

function submitErrorMessage(error) {
  return MESSAGE_FOR_STATUS[error?.status] ?? 'Something went wrong. Please try again.';
}

// #114: /signup?invite=... comes from an organisation's invite email. The link is checked on load
// so the page can say who invited the student and fill in the email the link is for.
function useInvite(inviteToken, setValues) {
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
  }, [inviteToken, setValues]);

  return { invite, inviteStatus };
}

function InvalidInvite() {
  return (
    <>
      <h1 className="guest__title">This invitation link doesn&apos;t work</h1>
      <p className="guest__subtitle">
        It may have expired or already been used. Ask the organisation to send you a new one.
      </p>
      <Link className="link" to="/signup">
        Create a regular account
      </Link>
    </>
  );
}

function SignUpIntro({ invite }) {
  return (
    <>
      <h1 className="guest__title">Create your account</h1>
      <p className="guest__subtitle">
        {invite ? (
          <>
            You&apos;ve been invited to join <strong>{invite.organisation_name}</strong>. Create your account to
            get your Org badge.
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
    </>
  );
}

function SignUpFields({ values, invite, emailError, errorFor, onChange, onBlur }) {
  const common = { onChange, onBlur };
  return (
    <>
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
        {...common}
        error={emailError}
      />
      <TextField
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="new-password"
        hint="At least 8 characters, with a letter and a number."
        value={values.password}
        {...common}
        error={errorFor('password')}
      />
      <TextField
        id="confirmPassword"
        name="confirmPassword"
        type="password"
        label="Confirm password"
        autoComplete="new-password"
        value={values.confirmPassword}
        {...common}
        error={errorFor('confirmPassword')}
      />
    </>
  );
}

function SubmitRow({ submitError, disabled, submitting }) {
  return (
    <div className="guest__actions">
      {submitError && (
        <p className="alert alert--error" role="alert">
          {submitError}
        </p>
      )}
      <button type="submit" className="button button--primary" disabled={disabled}>
        {submitting ? 'Creating account…' : 'Create account'}
      </button>
    </div>
  );
}

function SignInAside() {
  return (
    <>
      Already have an account?{' '}
      <Link className="link" to="/login">
        Sign in
      </Link>
    </>
  );
}

// The sign-up request; the invite token goes along only once the invite has been checked.
function signUpRequest(values, invite, inviteToken) {
  return {
    email: normalizeEmail(values.email),
    password: values.password,
    confirmPassword: values.confirmPassword,
    invite: invite ? inviteToken : undefined,
  };
}

// The form (children) once any invite is checked and usable; until then "Checking…", or why not.
function InviteGate({ inviteStatus, children }) {
  if (inviteStatus === 'checking') return <p role="status">Checking your invitation…</p>;
  if (inviteStatus === 'invalid') return <InvalidInvite />;
  return inviteStatus === 'none' || inviteStatus === 'ok' ? children : null;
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
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const { invite, inviteStatus } = useInvite(inviteToken, setValues);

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
      const { email } = await signUp(signUpRequest(values, invite, inviteToken));
      savePendingVerificationEmail(email);
      navigate('/check-email', { state: { email } });
    } catch (error) {
      handleFailure(error);
    }
  }

  // #6: a taken email is said under the field, in words that don't reveal the account.
  function handleFailure(error) {
    if (error?.status === CONFLICT) setEmailUnavailable(true);
    else setSubmitError(submitErrorMessage(error));
    setSubmitting(false);
  }

  return (
    <GuestLayout headerAside={<SignInAside />}>
      <InviteGate inviteStatus={inviteStatus}>
        <SignUpIntro invite={invite} />
        <form onSubmit={handleSubmit} noValidate>
          <SignUpFields
            values={values}
            invite={invite}
            emailError={emailUnavailable ? MESSAGES.emailUnavailable : visibleError('email')}
            errorFor={visibleError}
            onChange={handleChange}
            onBlur={handleBlur}
          />
          <SubmitRow submitError={submitError} disabled={!isValid || submitting} submitting={submitting} />
        </form>
      </InviteGate>
    </GuestLayout>
  );
}
