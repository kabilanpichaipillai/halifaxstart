import { Link, NavLink, Outlet } from 'react-router-dom';
import logoUrl from '../assets/hfxstart-logo.svg';

const NAV_ITEMS = [
  { to: '/checklist', label: 'Checklist' },
  { to: '/ask', label: 'Ask' },
  { to: '/profile', label: 'Profile' },
];

/**
 * Signed-in shell (wireframes pp. 16, 21): header with Checklist · Ask · Profile and the pinned
 * Emergency icon at the top right, then the verify banner. On a phone the CSS pins the same links
 * to a bar at the bottom of the screen. `variant="focused"` (onboarding, #13) has no links.
 * `banner` is shown under the header: App.jsx passes the verify banner, which needs the session
 * (src/auth), so this shared layout doesn't import auth and src/components stays independent of it
 * (#181: that import made src/auth and src/components a cycle).
 */
export default function AppLayout({ variant, banner = null }) {
  const focused = variant === 'focused';
  return (
    <div className={focused ? 'app app--focused' : 'app'}>
      <header className="app__header">
        <Link className="app__brand" to="/checklist">
          <img className="app__logo" src={logoUrl} alt="HfxStart" />
        </Link>
        <div className="app__header-end">
          {!focused && (
            <nav className="app-nav" aria-label="Main">
              {NAV_ITEMS.map(({ to, label }) => (
                <NavLink key={to} to={to} className="app-nav__link">
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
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
        </div>
      </header>
      {banner}

      <main className="app__content">
        <Outlet />
      </main>
    </div>
  );
}
