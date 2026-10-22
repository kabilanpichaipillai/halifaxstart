import { Navigate, Route, Routes } from 'react-router-dom';
import { USE_MOCK_API } from './api';
import { MOCK_GOOGLE_PATH } from './api/mockAuthApi';
import { GuestOnly, RequireAuth } from './auth/RouteGuards';
import MockGooglePage from './pages/MockGooglePage';
import AppLayout from './components/AppLayout';
import SignUpPage from './pages/SignUpPage';
import CheckEmailPage from './pages/CheckEmailPage';
import LoginPage from './pages/LoginPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ProfilePage from './pages/ProfilePage';
import ComingSoonPage from './pages/ComingSoonPage';
import EmergencyPage from './pages/EmergencyPage';
import OnboardingPage from './pages/onboarding/OnboardingPage';
import ChecklistPage from './pages/ChecklistPage';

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
      {/* #10: the mock's stand-in for Google. Outside GuestOnly, so signing in there doesn't
          bounce a new account to the checklist before it can go to onboarding. */}
      {USE_MOCK_API && <Route path={MOCK_GOOGLE_PATH} element={<MockGooglePage />} />}
      {/* #9: not guest-only, so a reset link still works in a browser that is signed in. */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {/* #63: no sign-in needed, so the page still opens offline when the session can't be checked. */}
      <Route element={<AppLayout />}>
        <Route path="/emergency" element={<EmergencyPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout variant="focused" />}>
          <Route path="/onboarding/:step?" element={<OnboardingPage />} />
        </Route>
        <Route element={<AppLayout />}>
          <Route path="/checklist" element={<ChecklistPage />} />
          <Route
            path="/checklist/add"
            element={
              <ComingSoonPage
                title="Add a task"
                description="Adding your own tasks is coming soon (#21)."
              />
            }
          />
          <Route
            path="/tasks/*"
            element={
              <ComingSoonPage
                title="Task details"
                description="The full task page is coming soon (#18)."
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
