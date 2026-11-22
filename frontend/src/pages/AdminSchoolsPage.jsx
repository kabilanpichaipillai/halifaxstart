import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  BookIcon,
  BuildingIcon,
  BusIcon,
  CapIcon,
  CheckCircleIcon,
  CompassIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from '../components/AdminIcons';
import { schoolsAdminApi } from '../api';

// #113: admin list of schools (wireframe #50, "Schools"). #165: restyle.
function shortWebsite(url) {
  if (!url) return '';
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
}

// Decoration only: each school gets one of these badges, picked from its id so it never changes.
const BADGES = [
  { icon: <CapIcon />, tone: 'warn' },
  { icon: <ShieldIcon />, tone: 'bad' },
  { icon: <BookIcon />, tone: 'good' },
  { icon: <CompassIcon />, tone: 'info' },
  { icon: <CapIcon />, tone: 'brand' },
];
const OTHER_BADGE = { icon: <BuildingIcon />, tone: 'neutral' };

function badgeFor(school) {
  if (school.short_name.toLowerCase() === 'other') return OTHER_BADGE;
  return BADGES[Math.abs(Number(school.id) || 0) % BADGES.length];
}

export default function AdminSchoolsPage() {
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    schoolsAdminApi
      .listSchools()
      .then((data) => {
        if (!cancelled) setSchools(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load schools.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = search.trim().toLowerCase();
  const visible = schools.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.short_name.toLowerCase().includes(q),
  );

  // The three cards only count the schools already loaded; nothing extra is stored or fetched.
  const total = schools.length;
  const active = schools.filter((s) => s.is_active).length;
  const withPass = schools.filter((s) => s.includes_transit_pass).length;
  const percent = (n) => (total ? Math.round((n / total) * 100) : 0);
  const stats = [
    {
      key: 'total',
      icon: <CapIcon />,
      tone: 'info',
      label: 'Total schools',
      value: String(total),
      hint: 'Active and inactive',
    },
    {
      key: 'active',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Active schools',
      value: `${active} of ${total}`,
      hint: `${percent(active)}% active`,
    },
    {
      key: 'pass',
      icon: <BusIcon />,
      tone: 'warn',
      label: 'Include a transit pass',
      value: `${withPass} of ${total}`,
      hint: `${percent(withPass)}% of schools`,
    },
  ];

  return (
    <div>
      <div className="admin-heading">
        <h1>Schools &amp; organisations</h1>
        {!loading && !error && <span className="admin-count">{total} configured</span>}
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
        <div className="admin-search">
          <SearchIcon />
          <input
            type="search"
            placeholder="Search schools"
            aria-label="Search schools"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Link className="admin-btn" to="/admin/schools/new">
          <PlusIcon />
          Add school
        </Link>
      </div>

      {loading && <Loader label="Loading schools…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <div className="admin-card">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Short name</th>
                <th>City</th>
                <th>Website</th>
                <th>Transit pass</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => {
                const badge = badgeFor(s);
                return (
                  <tr key={s.id}>
                    <td>
                      <span className="admin-name">
                        <span className={`admin-avatar admin-tone--${badge.tone}`}>{badge.icon}</span>
                        <span>{s.name}</span>
                      </span>
                    </td>
                    <td>
                      <span className="admin-code">{s.short_name}</span>
                    </td>
                    <td>
                      <span className="admin-city">
                        <PinIcon />
                        {s.city}
                      </span>
                    </td>
                    <td>
                      {s.website ? (
                        shortWebsite(s.website)
                      ) : (
                        <span className="admin-muted">Unspecified</span>
                      )}
                    </td>
                    <td>
                      <span
                        className={`admin-pill ${s.includes_transit_pass ? 'admin-pill--on' : 'admin-pill--off'}`}
                      >
                        {s.includes_transit_pass ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`admin-pill admin-pill--dot ${s.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}
                      >
                        {s.is_active ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td>
                      <Link className="admin-edit" to={`/admin/schools/${s.short_name.toLowerCase()}`}>
                        <PencilIcon />
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && (
            <p className="admin-empty">
              {total === 0 ? 'No schools yet.' : 'No schools match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
