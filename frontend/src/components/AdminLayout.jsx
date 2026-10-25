import { NavLink, Outlet } from 'react-router-dom';
import logoUrl from '../assets/hfxstart-logo-reverse.svg';

// #113: admin shell from the wireframes (dark top bar + left menu).
// Only the Schools link for now; the other admin areas arrive with part 2.
export default function AdminLayout() {
  return (
    <div className="admin">
      <header className="admin__bar">
        <span className="admin__brand">
          <img className="admin__logo" src={logoUrl} alt="HfxStart" />
          ADMIN
        </span>
      </header>
      <div className="admin__body">
        <nav className="admin__nav" aria-label="Admin">
          <NavLink to="/admin/schools">Schools &amp; organisations</NavLink>
        </nav>
        <main className="admin__main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}