import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

/** Screens that need a signed-in student; anyone else is sent to log in and brought back after. */
export function RequireAuth() {
  const { user, loading, loggedOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main className="screen screen--center">
        <p className="screen__text screen__text--muted" role="status">
          Loading…
        </p>
      </main>
    );
  }
  if (!user) {
    const state = loggedOut ? undefined : { from: location.pathname };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
}

/**
 * Log in: a student who is (or just got) signed in goes to the screen they asked for, else the
 * checklist. The form renders while the session check runs so it appears immediately.
 */
export function GuestOnly() {
  const { user } = useAuth();
  const location = useLocation();
  if (user) return <Navigate to={location.state?.from ?? '/checklist'} replace />;
  return <Outlet />;
}
