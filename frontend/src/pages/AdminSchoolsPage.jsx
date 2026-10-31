import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import { schoolsAdminApi } from '../api';

// #113: admin list of schools (wireframe #50, "Schools").
function shortWebsite(url) {
  if (!url) return '';
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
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

    return (
    <div>
      <h1>Schools &amp; organisations</h1>

      <div className="admin-toolbar">
        <input
          type="search"
          placeholder="Search schools"
          aria-label="Search schools"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Link className="admin-btn" to="/admin/schools/new">
          Add school
        </Link>
      </div>

      {loading && <Loader label="Loading schools…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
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
            {visible.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.short_name}</td>
                <td>{s.city}</td>
                <td>{shortWebsite(s.website)}</td>
                <td>{s.includes_transit_pass ? 'Yes' : 'No'}</td>
                <td>{s.is_active ? 'Yes' : 'No'}</td>
                <td>
                  <Link to={`/admin/schools/${s.short_name.toLowerCase()}`}>
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}