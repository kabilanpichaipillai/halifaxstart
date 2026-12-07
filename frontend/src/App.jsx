import { Navigate, Route, Routes } from 'react-router-dom';
import { MOCK_GOOGLE_PATH, USE_MOCK_API } from './api';
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/RouteGuards';
import MockGooglePage from './pages/MockGooglePage';
import AppLayout from './components/AppLayout';
import VerifyEmailBanner from './auth/VerifyEmailBanner';
import SignUpPage from './pages/SignUpPage';
import CheckEmailPage from './pages/CheckEmailPage';
import LoginPage from './pages/LoginPage';
import AdminSignInPage from './admin-pages/AdminSignInPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ProfilePage from './pages/ProfilePage';
import EditAnswersPage from './pages/EditAnswersPage';
import NotificationsPage from './pages/NotificationsPage';
import UnsubscribePage from './pages/UnsubscribePage';
import EmergencyPage from './pages/EmergencyPage';
import OnboardingPage from './pages/onboarding/OnboardingPage';
import ChecklistPage from './pages/ChecklistPage';
import AdminSchoolsPage from './admin-pages/AdminSchoolsPage';
import AdminLayout from './admin-pages/AdminLayout';
import AdminSchoolFormPage from './admin-pages/AdminSchoolFormPage';
import AdminOrganisationsPage from './admin-pages/AdminOrganisationsPage';
import AdminOrganisationFormPage from './admin-pages/AdminOrganisationFormPage';
import AdminTasksPage from './admin-pages/AdminTasksPage';
import AdminTaskFormPage from './admin-pages/AdminTaskFormPage';
import AdminEmergencyPage from './admin-pages/AdminEmergencyPage';
import AdminEmergencyFormPage from './admin-pages/AdminEmergencyFormPage';
import AdminConsulatesPage from './admin-pages/AdminConsulatesPage';
import AdminConsulateFormPage from './admin-pages/AdminConsulateFormPage';
import AdminPlacesPage from './admin-pages/AdminPlacesPage';
import AdminPlaceFormPage from './admin-pages/AdminPlaceFormPage';
import AdminGuidesPage from './admin-pages/AdminGuidesPage';
import AdminGuideFormPage from './admin-pages/AdminGuideFormPage';
import AdminFeedbackPage from './admin-pages/AdminFeedbackPage';
import AdminFeedbackTaskPage from './admin-pages/AdminFeedbackTaskPage';
import AdminReportsPage from './admin-pages/AdminReportsPage';
import AdminAssistantPage from './admin-pages/AdminAssistantPage';
import VisitPackPage from './pages/VisitPackPage';
import PersonalTaskPage from './pages/PersonalTaskPage';
import TaskPage from './pages/TaskPage';
import GuidePage from './pages/guide/GuidePage';
import NotAllowedPage from './pages/NotAllowedPage';
import AskPage from './pages/AskPage';
import PlacePage from './pages/PlacePage';

// Opt in to React Router v7 behaviour now so the upgrade is a no-op.
export const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// #181: the shell's verify banner, passed in so src/components doesn't import src/auth.
const VERIFY_BANNER = <VerifyEmailBanner />;

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/checklist" replace />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/check-email" element={<CheckEmailPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/admin/login" element={<AdminSignInPage />} />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      {/* #10: the mock's stand-in for Google. Outside GuestOnly, so signing in there doesn't
          bounce a new account to the checklist before it can go to onboarding. */}
      {USE_MOCK_API && <Route path={MOCK_GOOGLE_PATH} element={<MockGooglePage />} />}
      {/* #9: not guest-only, so a reset link still works in a browser that is signed in. */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {/* #186: an email's unsubscribe link works signed in or out. */}
      <Route path="/unsubscribe" element={<UnsubscribePage />} />
      {/* #63: no sign-in needed, so the page still opens offline when the session can't be checked. */}
      <Route element={<AppLayout banner={VERIFY_BANNER} />}>
        <Route path="/emergency" element={<EmergencyPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout variant="focused" banner={VERIFY_BANNER} />}>
          <Route path="/onboarding/:step?" element={<OnboardingPage />} />
          {/* #24: the guide is one step at a time with no bottom navigation (wireframes pp. 30–35). */}
          <Route path="/tasks/:taskId/guide/*" element={<GuidePage />} />
        </Route>
        <Route element={<AppLayout banner={VERIFY_BANNER} />}>
          <Route path="/admin/not-allowed" element={<NotAllowedPage />} />
          <Route path="/checklist" element={<ChecklistPage />} />
          <Route path="/tasks/personal/:taskId" element={<PersonalTaskPage />} />
          <Route path="/tasks/:taskId/visit" element={<VisitPackPage />} />
          <Route path="/tasks/:taskId" element={<TaskPage />} />
          <Route path="/ask" element={<AskPage />} />
          <Route path="/places/:placeId" element={<PlacePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/answers" element={<EditAnswersPage />} />
          <Route path="/settings/notifications" element={<NotificationsPage />} />
        </Route>
                {/* #113: the is_admin check is not enforced yet, so any signed-in user can open this. */}
              </Route>

      <Route element={<RequireAdmin />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin/schools" element={<AdminSchoolsPage />} />
          <Route path="/admin/schools/new" element={<AdminSchoolFormPage />} />
          <Route path="/admin/schools/:shortName" element={<AdminSchoolFormPage />} />
          <Route path="/admin/organisations" element={<AdminOrganisationsPage />} />
          <Route path="/admin/organisations/new" element={<AdminOrganisationFormPage />} />
          <Route path="/admin/organisations/:id" element={<AdminOrganisationFormPage />} />
          <Route path="/admin/tasks" element={<AdminTasksPage />} />
          <Route path="/admin/tasks/new" element={<AdminTaskFormPage />} />
          <Route path="/admin/tasks/:id" element={<AdminTaskFormPage />} />
          <Route path="/admin/emergency" element={<AdminEmergencyPage />} />
          <Route path="/admin/emergency/new" element={<AdminEmergencyFormPage />} />
          <Route path="/admin/emergency/:id" element={<AdminEmergencyFormPage />} />
          <Route path="/admin/consulates" element={<AdminConsulatesPage />} />
          <Route path="/admin/consulates/new" element={<AdminConsulateFormPage />} />
          <Route path="/admin/consulates/:countryCode" element={<AdminConsulateFormPage />} />
          <Route path="/admin/places" element={<AdminPlacesPage />} />
          <Route path="/admin/places/new" element={<AdminPlaceFormPage />} />
          <Route path="/admin/places/:id" element={<AdminPlaceFormPage />} />
          {/* #110/#23b (A9) */}
          <Route path="/admin/guides" element={<AdminGuidesPage />} />
          <Route path="/admin/guides/new" element={<AdminGuideFormPage />} />
          <Route path="/admin/guides/:id" element={<AdminGuideFormPage />} />
          <Route path="/admin/feedback" element={<AdminFeedbackPage />} />
          <Route path="/admin/feedback/:taskId" element={<AdminFeedbackTaskPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/admin/assistant" element={<AdminAssistantPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/checklist" replace />} />
    </Routes>
  );
}
