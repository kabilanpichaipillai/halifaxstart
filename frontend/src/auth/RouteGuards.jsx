import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import Loader from '../components/Loader';

/**
 * Whole-page wait while the session is checked. #165: full width on the shared backdrop (no
 * white phone column), with the loader centred in the window.
 */
function SessionCheck() {
  return (
    <main className="page-loading">
      <Loader />
    </main>
  );
}

/**
 * Screens that need a signed-in student with an activated account. Anyone signed out is sent to
 * log in and brought back after; a student who hasn't opened the activation link in their email
 * yet (email or Google sign-up) waits on "Check your email".
 */
export function RequireAuth() {
  const { user, loading, loggedOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return <SessionCheck />;
  }
  if (!user) {
    const state = loggedOut ? undefined : { from: location.pathname };
    return <Navigate to="/login" replace state={state} />;
  }
  if (!user.isVerified) return <Navigate to="/check-email" replace />;
  return <Outlet />;
}

/**
 * Log in: a student who is (or just got) signed in goes to the screen they asked for, else the
 * checklist, or to "Check your email" until the account is activated. The form renders while the
 * session check runs so it appears immediately.
 */
export function GuestOnly() {
  const { user } = useAuth();
  const location = useLocation();
  if (user && !user.isVerified) return <Navigate to="/check-email" replace />;
  if (user) return <Navigate to={location.state?.from ?? '/checklist'} replace />;
  return <Outlet />;
}
/**
 * Admin screens (REQ-AUTH-006). Signed out goes to the admin sign-in; a signed-in student sees
 * "Not allowed"; only an admin gets through. The server still refuses students (403), so this
 * guard is the friendly side of the rule.
 */
export function RequireAdmin() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SessionCheck />;
  }
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!user.isAdmin) return <Navigate to="/admin/not-allowed" replace />;
  return <Outlet />;
}
