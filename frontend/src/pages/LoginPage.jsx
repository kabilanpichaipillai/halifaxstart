import { useState } from 'react';
import { Link } from 'react-router-dom';
import GoogleButton from '../components/GoogleButton';
import GuestLayout from '../components/GuestLayout';
import { useAuth } from '../auth/AuthContext';
import SignInForm from '../auth/SignInForm';
import { useSignInForm } from '../auth/useSignInForm';

export default function LoginPage() {
  const { logIn } = useAuth();
  const [rememberMe, setRememberMe] = useState(false);
  // On success the GuestOnly route guard moves the student into the app.
  const form = useSignInForm((email, password) => logIn({ email, password, rememberMe }));

  return (
    <GuestLayout
      headerAside={
        <>
          New here?{' '}
          <Link className="link" to="/signup">
            Create an account
          </Link>
        </>
      }
    >
      <h1 className="guest__title">Sign in</h1>

      <SignInForm form={form} emailPlaceholder="you@example.com">
        <div className="login-options">
          <label className="checkbox" htmlFor="rememberMe">
            <input
              id="rememberMe"
              name="rememberMe"
              type="checkbox"
              className="checkbox__input"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            Remember me
          </label>
          <Link className="link login-options__forgot" to="/forgot-password">
            Forgot password?
          </Link>
        </div>
      </SignInForm>

      <p className="divider" aria-hidden="true">
        or
      </p>
      <GoogleButton origin="login" rememberMe={rememberMe} />
    </GuestLayout>
  );
}
