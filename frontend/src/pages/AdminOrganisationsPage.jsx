import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  BuildingIcon,
  CapIcon,
  CheckCircleIcon,
  GlobeIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
} from '../components/AdminIcons';
import { organisationsAdminApi } from '../api';
import { ORG_TYPES } from '../api/httpOrganisationsAdminApi';

// #50: admin list of organisations (wireframe #50, "Organisations"). #165: restyle.
export function typeLabel(value) {
  return ORG_TYPES.find((t) => t.value === value)?.label ?? value;
}

// Decoration only: the badge and colour follow the organisation's type.
const TYPE_BADGES = {
  student_union: { icon: <UsersIcon />, tone: 'info' },
  international_office: { icon: <GlobeIcon />, tone: 'brand' },
};
const OTHER_BADGE = { icon: <BuildingIcon />, tone: 'neutral' };

export default function AdminOrganisationsPage() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    organisationsAdminApi
      .listOrganisations()
      .then((data) => {
        if (!cancelled) setOrgs(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load organisations.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = search.trim().toLowerCase();
  const visible = orgs.filter(
    (o) =>
      !q ||
      o.name.toLowerCase().includes(q) ||
      (o.school_name ?? '').toLowerCase().includes(q),
  );

  // The three cards only count the organisations already loaded; nothing extra is stored or fetched.
  const total = orgs.length;
  const verified = orgs.filter((o) => o.is_verified).length;
  const schoolsCovered = new Set(orgs.map((o) => o.school_id)).size;
  const stats = [
    {
      key: 'total',
      icon: <UsersIcon />,
      tone: 'info',
      label: 'Total organisations',
      value: String(total),
      hint: 'Verified and unverified',
    },
    {
      key: 'verified',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Verified organisations',
      value: `${verified} of ${total}`,
      hint: `${total - verified} waiting for verification`,
    },
    {
      key: 'schools',
      icon: <CapIcon />,
      tone: 'brand',
      label: 'Schools covered',
      value: String(schoolsCovered),
      hint: 'With at least one organisation',
    },
  ];

  return (
    <div>
      <div className="admin-heading">
        <h1>Organisations</h1>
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
            placeholder="Search organisations"
            aria-label="Search organisations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Link className="admin-btn" to="/admin/organisations/new">
          <PlusIcon />
          Add organisation
        </Link>
      </div>

      {loading && <Loader label="Loading organisations…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
        <div className="admin-card">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>School</th>
                <th>Type</th>
                <th>Verified</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => {
                const badge = TYPE_BADGES[o.type] ?? OTHER_BADGE;
                return (
                  <tr key={o.id}>
                    <td>
                      <span className="admin-name">
                        <span className={`admin-avatar admin-tone--${badge.tone}`}>{badge.icon}</span>
                        <span>{o.name}</span>
                      </span>
                    </td>
                    <td>{o.school_name}</td>
                    <td>
                      <span className={`admin-pill admin-tone--${badge.tone}`}>{typeLabel(o.type)}</span>
                    </td>
                    <td>
                      <span
                        className={`admin-pill admin-pill--dot ${o.is_verified ? 'admin-pill--on' : 'admin-pill--off'}`}
                      >
                        {o.is_verified ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td>
                      <Link className="admin-edit" to={`/admin/organisations/${o.id}`}>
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
              {total === 0 ? 'No organisations yet.' : 'No organisations match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
