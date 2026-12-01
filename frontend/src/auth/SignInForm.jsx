import TextField from '../components/TextField';

/**
 * #179: the sign-in form both sign-in pages show, driven by useSignInForm. children go between the
 * password and the Sign in button (the student page's Remember me and Forgot password).
 */
export default function SignInForm({ form, emailPlaceholder, children }) {
  return (
    <form onSubmit={form.handleSubmit} noValidate>
      <TextField
        id="email"
        name="email"
        type="email"
        label="Email"
        placeholder={emailPlaceholder}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="email"
        value={form.email}
        onChange={form.changeEmail}
      />
      <TextField
        id="password"
        name="password"
        type="password"
        label="Password"
        autoComplete="current-password"
        value={form.password}
        onChange={form.changePassword}
      />

      {children}

      <div className="guest__actions">
        {form.submitError && (
          <p className="alert alert--error" role="alert">
            {form.submitError}
          </p>
        )}
        <button type="submit" className="button button--primary" disabled={!form.canSubmit}>
          {form.submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </div>
    </form>
  );
}
