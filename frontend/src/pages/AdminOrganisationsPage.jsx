import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import { organisationsAdminApi } from '../api';
import { ORG_TYPES } from '../api/httpOrganisationsAdminApi';

// #50: admin list of organisations (wireframe #50, "Organisations").
export function typeLabel(value) {
  return ORG_TYPES.find((t) => t.value === value)?.label ?? value;
}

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

  return (
    <div>
      <h1>Organisations</h1>

      <div className="admin-toolbar">
        <input
          type="search"
          placeholder="Search organisations"
          aria-label="Search organisations"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Link className="admin-btn" to="/admin/organisations/new">
          Add organisation
        </Link>
      </div>

      {loading && <Loader label="Loading organisations…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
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
            {visible.map((o) => (
              <tr key={o.id}>
                <td>{o.name}</td>
                <td>{o.school_name}</td>
                <td>{typeLabel(o.type)}</td>
                <td>{o.is_verified ? 'Yes' : 'No'}</td>
                <td>
                  <Link to={`/admin/organisations/${o.id}`}>Edit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
