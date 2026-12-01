import { useNavigate } from 'react-router-dom';
import GuestLayout from '../components/GuestLayout';
import { useAuth } from '../auth/AuthContext';
import SignInForm from '../auth/SignInForm';
import { useSignInForm } from '../auth/useSignInForm';

// #158: the admin console's own sign-in, with the same lockout and generic error as the student
// sign-in (wireframe #4), but no Remember me or Google.
export default function AdminSignInPage() {
  const navigate = useNavigate();
  const { adminLogIn } = useAuth();
  const form = useSignInForm(async (email, password) => {
    await adminLogIn({ email, password, rememberMe: false });
    navigate('/admin/schools', { replace: true });
  });

  return (
    <GuestLayout>
      <h1 className="guest__title">Admin sign in</h1>
      <SignInForm form={form} />
    </GuestLayout>
  );
}
