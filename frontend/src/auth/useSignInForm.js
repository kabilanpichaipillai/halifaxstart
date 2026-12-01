import { useEffect, useRef, useState } from 'react';
import { TOO_MANY_REQUESTS, UNAUTHORIZED, UNPROCESSABLE } from '../api/statusCodes';
import { MESSAGES, normalizeEmail } from '../validation/signup';

/*
 * #179: the email + password form the student sign-in (#5) and the admin sign-in (#158) share; each
 * page used to have its own copy. Only the sign-in call differs, so the page passes it in.
 */

// #5: 10 failures in 15 minutes lock the email for 15 minutes (used if the server sends no Retry-After).
const LOCKOUT_MINUTES = 15;
const SECONDS_PER_MINUTE = 60;
const LOCKOUT_SECONDS = LOCKOUT_MINUTES * SECONDS_PER_MINUTE;
const MS_PER_SECOND = 1000;

// #5: one generic message for any bad credentials; never say whether the email or password was wrong.
const MESSAGE_FOR_STATUS = {
  [UNAUTHORIZED]: MESSAGES.invalidCredentials,
  [UNPROCESSABLE]: MESSAGES.invalidCredentials,
  [TOO_MANY_REQUESTS]: MESSAGES.tooManyAttempts,
};

/** What a failed sign-in shows; anything else (e.g. no network) gets a retry message. */
export function signInErrorMessage(error) {
  return MESSAGE_FOR_STATUS[error?.status] ?? 'Something went wrong. Please try again.';
}

/**
 * State and handlers for a sign-in form. signIn(email, password) signs in (the email already trimmed
 * and lower case) and does whatever follows on success. Sign in stays off until both fields are
 * filled; a failure clears the password; after "Too many attempts" it stays off for that email
 * until the lockout ends (wireframe page 5), while another email can still try.
 */
export function useSignInForm(signIn) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lockedEmail, setLockedEmail] = useState('');
  const lockTimer = useRef();

  useEffect(() => () => clearTimeout(lockTimer.current), []);

  const lockedOut = lockedEmail !== '' && normalizeEmail(email) === lockedEmail;
  const canSubmit = email.trim() !== '' && password !== '' && !submitting && !lockedOut;

  function lockOut(normalized, retryAfter) {
    setLockedEmail(normalized);
    clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(() => setLockedEmail(''), (retryAfter || LOCKOUT_SECONDS) * MS_PER_SECOND);
  }

  function changeEmail(event) {
    setEmail(event.target.value);
    setSubmitError('');
  }

  function changePassword(event) {
    setPassword(event.target.value);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;

    const normalized = normalizeEmail(email);
    setSubmitting(true);
    setSubmitError('');
    try {
      await signIn(normalized, password);
    } catch (error) {
      if (error?.status === TOO_MANY_REQUESTS) lockOut(normalized, error.retryAfter);
      setSubmitError(signInErrorMessage(error));
      setPassword('');
      setSubmitting(false);
    }
  }

  return { email, password, submitError, submitting, canSubmit, changeEmail, changePassword, handleSubmit };
}
