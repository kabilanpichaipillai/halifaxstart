import { useState } from 'react';
import { Link } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import TextField from '../components/TextField';
import { authApi } from '../api';
import { isValidEmail, MESSAGES, normalizeEmail } from '../validation/signup';

// #9: shown whether or not the email has an account, so nobody can fish for registered emails.
export const RESET_SENT_MESSAGE = 'If an account uses that email, we’ve sent a link.';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const canSubmit = email.trim() !== '' && !submitting;

  function handleEmailChange(event) {
    setEmail(event.target.value);
    setEmailError('');
    setSubmitError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    if (!isValidEmail(email)) {
      setEmailError(MESSAGES.emailInvalid);
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      await authApi.requestPasswordReset(normalizeEmail(email));
      setSent(true);
    } catch {
      // The backend answers 202 for any email, so only a network or server failure lands here.
      setSubmitError('Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    // Wireframe page 6: "Back to sign in" in the top bar; after sending, the message replaces the form.
    <GuestLayout
      headerAside={
        <Link className="link" to="/login">
          Back to sign in
        </Link>
      }
    >
      <h1 className="guest__title">Reset your password</h1>

      {sent ? (
        <p className="alert alert--success" role="status">
          {RESET_SENT_MESSAGE}
        </p>
      ) : (
        <>
          <p className="guest__subtitle">
            Enter the email you signed up with and we’ll send you a link.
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
              value={email}
              onChange={handleEmailChange}
              error={emailError}
            />

            <div className="guest__actions">
              {submitError && (
                <p className="alert alert--error" role="alert">
                  {submitError}
                </p>
              )}
              <button type="submit" className="button button--primary" disabled={!canSubmit}>
                {submitting ? 'Sending…' : 'Send reset link'}
              </button>
            </div>
          </form>
        </>
      )}
    </GuestLayout>
  );
}
