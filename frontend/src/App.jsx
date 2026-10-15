import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, RequireAuth } from './auth/RouteGuards';
import AppLayout from './components/AppLayout';
import SignUpPage from './pages/SignUpPage';
import CheckEmailPage from './pages/CheckEmailPage';
import LoginPage from './pages/LoginPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ProfilePage from './pages/ProfilePage';
import ComingSoonPage from './pages/ComingSoonPage';
import PlaceholderPage from './pages/PlaceholderPage';

// Opt in to React Router v7 behaviour now so the upgrade is a no-op.
export const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/checklist" replace />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/check-email" element={<CheckEmailPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route
        path="/forgot-password"
        element={
          <PlaceholderPage
            title="Forgot password"
            description="Resetting your password is coming soon (#7)."
          />
        }
      />
      <Route
        path="/auth/google"
        element={
          <PlaceholderPage
            title="Continue with Google"
            description="Google sign-in is coming soon (#10)."
          />
        }
      />
      <Route
        path="/emergency"
        element={
          <PlaceholderPage title="Emergency" description="Emergency contacts are coming soon (#63)." />
        }
      />

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route
            path="/onboarding"
            element={
              <ComingSoonPage
                title="Welcome"
                description="Onboarding questions are coming soon (#13)."
              />
            }
          />
          <Route
            path="/checklist"
            element={
              <ComingSoonPage
                title="My checklist"
                description="Your Halifax checklist is coming soon (#17)."
              />
            }
          />
          <Route
            path="/ask"
            element={<ComingSoonPage title="Ask" description="The assistant is coming soon (#57)." />}
          />
          <Route path="/profile" element={<ProfilePage />} />
          <Route
            path="/settings/notifications"
            element={
              <ComingSoonPage
                title="Reminders"
                description="Reminder settings are coming soon (#62)."
              />
            }
          />
          <Route
            path="/account"
            element={
              <ComingSoonPage title="Account" description="Account settings are coming soon (#14)." />
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/checklist" replace />} />
    </Routes>
  );
}
