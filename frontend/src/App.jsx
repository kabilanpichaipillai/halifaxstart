import { Navigate, Route, Routes } from 'react-router-dom';
import SignUpPage from './pages/SignUpPage';
import CheckEmailPage from './pages/CheckEmailPage';
import PlaceholderPage from './pages/PlaceholderPage';

// Opt in to React Router v7 behaviour now so the upgrade is a no-op.
export const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/signup" replace />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/check-email" element={<CheckEmailPage />} />
      <Route
        path="/login"
        element={<PlaceholderPage title="Log in" description="Log in is coming soon (#5)." />}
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
        path="/onboarding"
        element={
          <PlaceholderPage title="Welcome" description="Onboarding questions are coming soon (#13)." />
        }
      />
      <Route path="*" element={<Navigate to="/signup" replace />} />
    </Routes>
  );
}
