import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from '../components/AdminIcons';
import { emergencyAdminApi, schoolsAdminApi } from '../api';
import { SECTIONS, sectionLabel } from '../api/httpEmergencyAdminApi';

// A10, #118/#162: admin list of the numbers on the student Emergency page. A number is turned
// off, never deleted.
const SECTION_TONES = {
  emergency: 'warn',
  campus_security: 'info',
  mental_health: 'brand',
  health: 'good',
  police: 'neutral',
};

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminEmergencyPage() {
  const [contacts, setContacts] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('');
  const [audience, setAudience] = useState('');
  const [status, setStatus] = useState('all');

  useEffect(() => {
    let cancelled = false;
    Promise.all([emergencyAdminApi.listContacts(), schoolsAdminApi.listSchools()])
      .then(([loadedContacts, loadedSchools]) => {
        if (cancelled) return;
        setContacts(loadedContacts);
        setSchools(loadedSchools);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the emergency numbers.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = search.trim().toLowerCase();
  const visible = contacts.filter(
    (c) =>
      (!q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)) &&
      (!section || c.section === section) &&
      (!audience ||
        (audience === 'everyone' ? c.school_id === null : String(c.school_id) === audience)) &&
      (status === 'all' || (status === 'active') === c.is_active),
  );

  // The three cards only count the numbers already loaded; nothing extra is stored or fetched.
  const total = contacts.length;
  const active = contacts.filter((c) => c.is_active).length;
  const unverified = contacts.filter((c) => c.is_active && !c.last_verified_at).length;
  const stats = [
    {
      key: 'total',
      icon: <PhoneIcon />,
      tone: 'info',
      label: 'Total numbers',
      value: String(total),
      hint: 'Active and turned off',
    },
    {
      key: 'active',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Active numbers',
      value: `${active} of ${total}`,
      hint: `${total - active} turned off`,
    },
    {
      key: 'unverified',
      icon: <ShieldIcon />,
      tone: 'warn',
      label: 'Not yet verified',
      value: String(unverified),
      hint: 'Active numbers to check before release',
    },
  ];

  return (
    <div>
      <div className="admin-heading">
        <h1>Emergency contacts</h1>
        {!loading && !error && <span className="admin-count">{total} numbers</span>}
      </div>

      {!loading && !error && (
        <div className="admin-stats">
          {stats.map((s) => (
            <div className="admin-stat" key={s.key}>
              <span className={`admin-stat__icon admin-tone--${s.tone}`}>{s.icon}</span>
              <span className="admin-stat__body">
                <span className="admin-stat__label">{s.label}</span>
                <span className="admin-stat__value">{s.value}</span>
                <span className="admin-stat__hint">{s.hint}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="admin-toolbar">
        <div className="admin-filters">
          <div className="admin-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search numbers"
              aria-label="Search numbers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="admin-select"
            aria-label="Section"
            value={section}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">All sections</option>
            {SECTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            className="admin-select"
            aria-label="Shows to"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
          >
            <option value="">All students and schools</option>
            <option value="everyone">Every student</option>
            {schools.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="admin-select"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Active and turned off</option>
            <option value="active">Active only</option>
            <option value="off">Turned off only</option>
          </select>
        </div>
        <Link className="admin-btn" to="/admin/emergency/new">
          <PlusIcon />
          Add number
        </Link>
      </div>

      {loading && <Loader label="Loading emergency numbers…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <div className="admin-card">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Section</th>
                <th>Shows to</th>
                <th>Verified</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="admin-name">
                      <span className={`admin-avatar admin-tone--${SECTION_TONES[c.section] ?? 'neutral'}`}>
                        <PhoneIcon />
                      </span>
                      <span>
                        {c.name}
                        <span className="admin-sub">{c.phone}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <span className={`admin-pill admin-tone--${SECTION_TONES[c.section] ?? 'neutral'}`}>
                      {sectionLabel(c.section)}
                    </span>
                  </td>
                  <td>{c.school_id === null ? 'Every student' : c.school_short_name}</td>
                  <td>
                    {c.last_verified_at ? (
                      formatDate(c.last_verified_at)
                    ) : (
                      <span className="admin-pill admin-pill--dot admin-pill--off">Not yet</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`admin-pill admin-pill--dot ${c.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}
                    >
                      {c.is_active ? 'Yes' : 'No'}
                    </span>
                  </td>
                  <td>
                    <Link className="admin-edit" to={`/admin/emergency/${c.id}`}>
                      <PencilIcon />
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <p className="admin-empty">
              {total === 0 ? 'No numbers yet.' : 'No numbers match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
