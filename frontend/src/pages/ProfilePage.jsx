import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import ProfileAddress from '../components/ProfileAddress';

// #165: each menu entry is a card with an icon and a one-line hint. The hint sits outside the
// link (tied to it with aria-describedby) so the link's name stays the bare label.
const MENU_ITEMS = [
  {
    to: '/profile/answers',
    label: 'Edit my answers',
    hint: 'School, program, arrival date, home country and student type.',
    tone: 'brand',
    icon: (
      <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
    ),
  },
  {
    to: '/settings/notifications',
    label: 'Notifications',
    hint: 'Deadline reminders, next-step emails and the weekly summary.',
    tone: 'info',
    icon: (
      <>
        <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </>
    ),
  },
  {
    to: '/emergency',
    label: 'Emergency contacts',
    hint: '911, campus security, crisis lines and your consulate.',
    tone: 'bad',
    icon: (
      <>
        <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" />
        <path d="M12 8v4.5M12 15.8v.1" />
      </>
    ),
  },
];

// #114: shown to students who signed up through an organisation invite.
function OrgBadge({ name }) {
  if (!name) return null;
  return (
    <p className="profile__org">
      <span className="chip profile__org-badge">Org</span>{' '}
      <span className="profile__org-name">{name}</span>
    </p>
  );
}

// #5 (wireframe G): Log out lives in the Profile menu and ends the session on this device.
export default function ProfilePage() {
  const { user, logOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const { displayName, email, organisationName } = user ?? {};
  const name = displayName || 'Student';

  async function handleLogOut() {
    setLoggingOut(true);
    // Once signed out, the route guard sends the student to the log in screen.
    await logOut().catch(() => {});
  }

  return (
    <div className="screen__body profile-home">
      <h1 className="screen__title profile-home__title">Profile</h1>

      <section className="profile-hero" aria-label="Your account">
        <span className="profile-hero__avatar" aria-hidden="true">
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="profile-hero__text">
          <p className="profile-hero__name">{name}</p>
          <p className="profile-hero__email">{email}</p>
          <OrgBadge name={organisationName} />
        </div>
        <button
          type="button"
          className="button button--secondary profile-hero__logout"
          onClick={handleLogOut}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </section>

      {/* #15: optional, and only ever shown here and in the student's own visit pack. */}
      <ProfileAddress />

      <h2 className="profile-home__section">Settings</h2>
      <ul className="profile-cards" aria-label="Profile menu">
        {MENU_ITEMS.map(({ to, label, hint, tone, icon }) => {
          const hintId = `profile-card-${to.replaceAll('/', '-')}`;
          return (
            <li key={to} className="profile-card">
              <span className={`profile-card__icon admin-tone--${tone}`} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  {icon}
                </svg>
              </span>
              <Link className="profile-card__link" to={to} aria-describedby={hintId}>
                {label}
              </Link>
              <p className="profile-card__hint" id={hintId}>
                {hint}
              </p>
              <span className="profile-card__arrow" aria-hidden="true">
                →
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
