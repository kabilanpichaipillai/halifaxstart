import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const MENU_ITEMS = [
  { to: '/profile/answers', label: 'Edit my answers' },
  { to: '/settings/notifications', label: 'Notifications' },
  { to: '/emergency', label: 'Emergency contacts' },
  { to: '/account', label: 'Account' },
];

// #5 (wireframe G): Log out lives in the Profile menu and ends the session on this device.
export default function ProfilePage() {
  const { user, logOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogOut() {
    setLoggingOut(true);
    // Once signed out, the route guard sends the student to the log in screen.
    await logOut().catch(() => {});
  }

  return (
    <div className="screen__body">
      <h1 className="screen__title">Profile</h1>

      {/* #114: shown to students who signed up through an organisation invite. */}
      {user?.organisationName && (
        <p className="profile__org">
          <span className="chip profile__org-badge">Org</span>{' '}
          <span className="profile__org-name">{user.organisationName}</span>
        </p>
      )}

      <ul className="menu" aria-label="Profile menu">
        {MENU_ITEMS.map(({ to, label }) => (
          <li key={to}>
            <Link className="menu__item" to={to}>
              {label}
            </Link>
          </li>
        ))}
      </ul>

      <div className="screen__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={handleLogOut}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>
    </div>
  );
}
