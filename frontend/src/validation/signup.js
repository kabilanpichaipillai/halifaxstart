export const PASSWORD_MIN_LENGTH = 8;

export const MESSAGES = {
  emailRequired: 'Enter your email.',
  emailInvalid: 'Enter a valid email address, like you@example.com.',
  passwordRule: 'Password must be at least 8 characters and include a letter and a number.',
  confirmRequired: 'Re-enter your password.',
  confirmMismatch: "Passwords don't match.",
  // #5/#6: one generic message for bad credentials and for an already-registered email, so it
  // never reveals whether an account exists.
  invalidCredentials: 'Invalid email or password.',
  // #6: sign-up wording for an already-registered email (wireframe page 3).
  emailUnavailable: "That email can't be used.",
  tooManyAttempts: 'Too many attempts. Try again in 15 minutes.',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Emails are stored lowercase so capitalisation can't create duplicate accounts.
export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

export function isValidEmail(email) {
  return EMAIL_PATTERN.test(normalizeEmail(email));
}

export function isValidPassword(password) {
  return (
    password.length >= PASSWORD_MIN_LENGTH && /[A-Za-z]/.test(password) && /\d/.test(password)
  );
}

/** Returns an object of field -> message for every invalid field (empty when the form is valid). */
export function validateSignUp({ email, password, confirmPassword }) {
  const errors = {};

  if (!email.trim()) errors.email = MESSAGES.emailRequired;
  else if (!isValidEmail(email)) errors.email = MESSAGES.emailInvalid;

  return { ...errors, ...validateNewPassword({ password, confirmPassword }) };
}

/** #9: Set new password uses the same password rule and confirm check as sign-up. */
export function validateNewPassword({ password, confirmPassword }) {
  const errors = {};

  if (!isValidPassword(password)) errors.password = MESSAGES.passwordRule;

  if (!confirmPassword) errors.confirmPassword = MESSAGES.confirmRequired;
  else if (confirmPassword !== password) errors.confirmPassword = MESSAGES.confirmMismatch;

  return errors;
}
