import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import logoUrl from '../assets/hfxstart-logo-navy.svg';
import { useAuth } from '../auth/AuthContext';
import {
  BuildingIcon,
  CapIcon,
  FlagIcon,
  GlobeIcon,
  ListIcon,
  PhoneIcon,
  PinIcon,
  SignpostIcon,
  ThumbIcon,
} from './AdminIcons';
import AdminChatIcon from './AdminChatIcon';
// #113: admin shell from the wireframes (dark top bar + left menu).
// Schools and Organisations links; the other admin areas arrive with part 2.
// #150: Sign out in the top bar. #165: restyle (icons in the menu, ADMIN badge).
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
          <span className="admin__badge">ADMIN</span>
        </span>
        <button type="button" className="admin__signout" onClick={handleSignOut}>
          Sign out
        </button>
      </header>
      <div className="admin__body">
        <nav className="admin__nav" aria-label="Admin">
          <NavLink to="/admin/schools">
            <CapIcon />
            Schools
          </NavLink>
          <NavLink to="/admin/organisations">
            <BuildingIcon />
            Organisations
          </NavLink>
          <NavLink to="/admin/tasks">
            <ListIcon />
            Tasks
          </NavLink>
          <NavLink to="/admin/emergency">
            <PhoneIcon />
            Emergency contacts
          </NavLink>
          {/* #64 (A4) */}
          <NavLink to="/admin/consulates">
            <GlobeIcon />
            Consulates
          </NavLink>
          {/* #56 (A2) */}
          <NavLink to="/admin/places">
            <PinIcon />
            Places
          </NavLink>
          {/* #110/#23b (A9) */}
          <NavLink to="/admin/guides">
            <SignpostIcon />
            Guides
          </NavLink>
          {/* #49 (A6) */}
          <NavLink to="/admin/feedback">
            <ThumbIcon />
            Feedback
          </NavLink>
          {/* #112 (A5) */}
          <NavLink to="/admin/reports">
            <FlagIcon />
            Reports
          </NavLink>
          {/* #52b (A7) */}
          <NavLink to="/admin/assistant">
            <AdminChatIcon />
            Assistant
          </NavLink>
        </nav>
        <main className="admin__main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
