import { Link, NavLink, Outlet } from 'react-router-dom';
import logoUrl from '../assets/hfxstart-logo.svg';
import VerifyEmailBanner from './VerifyEmailBanner';

const NAV_ITEMS = [
  { to: '/checklist', label: 'Checklist' },
  { to: '/ask', label: 'Ask' },
  { to: '/profile', label: 'Profile' },
];

/**
 * Signed-in shell: header with the pinned Emergency icon, verify banner, bottom navigation.
 * `variant="focused"` (onboarding, #13) is the full-width web layout without the bottom navigation.
 */
export default function AppLayout({ variant }) {
  const focused = variant === 'focused';
  return (
    <div className={focused ? 'app app--focused' : 'app'}>
      <header className="app__header">
        <Link className="app__brand" to="/checklist">
          <img className="app__logo" src={logoUrl} alt="HfxStart" />
        </Link>
        <Link className="app__emergency" to="/emergency" aria-label="Emergency contacts">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"
              fill="currentColor"
            />
          </svg>
        </Link>
      </header>
      <VerifyEmailBanner />

      <main className="app__content">
        <Outlet />
      </main>

      {!focused && (
        <nav className="bottom-nav" aria-label="Main">
          {NAV_ITEMS.map(({ to, label }) => (
            <NavLink key={to} to={to} className="bottom-nav__link">
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
