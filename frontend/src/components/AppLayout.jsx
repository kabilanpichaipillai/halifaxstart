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
        {/* #143: a NavLink so the icon fills red while the Emergency page is open. */}
        <NavLink className="app__emergency" to="/emergency" aria-label="Emergency contacts">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M12 8v4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="12" cy="15.75" r="1.25" fill="currentColor" />
          </svg>
        </NavLink>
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
