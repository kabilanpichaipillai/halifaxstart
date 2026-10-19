import { Link, NavLink, Outlet } from 'react-router-dom';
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
          HfxStart
        </Link>
        <Link className="app__emergency" to="/emergency" aria-label="Emergency contacts">
          <span aria-hidden="true">✚</span>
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
