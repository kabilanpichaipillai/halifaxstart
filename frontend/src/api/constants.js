// #6: Resend is disabled for 60 seconds after each tap (the backend enforces the same window).
export const RESEND_COOLDOWN_SECONDS = 60;

// #6: the verification link works once and expires after 24 hours.
export const VERIFICATION_LINK_HOURS = 24;

// #5: "Remember me" keeps the student logged in for 30 days; otherwise the session ends with the browser.
export const REMEMBER_ME_DAYS = 30;

// #5: 10 failed logins within 15 minutes lock the account for 15 minutes.
export const LOGIN_ATTEMPT_LIMIT = 10;
export const LOGIN_ATTEMPT_WINDOW_MINUTES = 15;
export const LOCKOUT_MINUTES = 15;

// #9: the password reset link works once and expires after 1 hour.
export const RESET_LINK_HOURS = 1;

// #155: users.display_name is VARCHAR(100); the backend refuses longer names with 422.
export const DISPLAY_NAME_MAX_LENGTH = 100;
