import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import logoUrl from '../assets/hfxstart-logo-navy.svg';
import { useAuth } from '../auth/AuthContext';

// #113: admin shell from the wireframes (dark top bar + left menu).
// Only the Schools link for now; the other admin areas arrive with part 2.
// #150: Sign out in the top bar.
export default function AdminLayout() {
  const navigate = useNavigate();
  const { logOut } = useAuth();

  async function handleSignOut() {
    // Go to the admin sign-in first, so the student sign-in guard doesn't catch the redirect.
    navigate('/admin/login', { replace: true });
    await logOut();
  }

  return (
    <div className="admin">
      <header className="admin__bar">
        <span className="admin__brand">
          <img className="admin__logo" src={logoUrl} alt="HfxStart" />
          ADMIN
        </span>
        <button type="button" className="admin__signout" onClick={handleSignOut}>
          Sign out
        </button>
      </header>
      <div className="admin__body">
        <nav className="admin__nav" aria-label="Admin">
          <NavLink to="/admin/schools">Schools</NavLink>
          <NavLink to="/admin/organisations">Organisations</NavLink>
        </nav>
        <main className="admin__main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}