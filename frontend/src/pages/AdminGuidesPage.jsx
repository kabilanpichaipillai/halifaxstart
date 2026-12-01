import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Loader from '../components/Loader';
import { PencilIcon, PlusIcon } from '../components/AdminIcons';
import { guidesAdminApi } from '../admin-api';
import { formatAdminDate } from '../admin/consulates';

function GuideRow({ guide: g }) {
  return (
    <tr>
      <td>
        <span className="admin-name">{g.title}</span>
      </td>
      <td>{g.task.title}</td>
      <td>{g.step_count}</td>
      <td>
        <span
          className={`admin-pill admin-pill--dot ${g.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}
        >
          {g.is_active ? 'Yes' : 'No'}
        </span>
      </td>
      <td>{formatAdminDate(g.updated_at) ?? <span className="admin-muted">Never</span>}</td>
      <td>
        <Link className="admin-edit" to={`/admin/guides/${g.id}`} aria-label={`Edit ${g.title}`}>
          <PencilIcon />
          Edit
        </Link>
      </td>
    </tr>
  );
}

/** #110/#23b (A9): every guided application, with the task it belongs to. */
export default function AdminGuidesPage() {
  const location = useLocation();
  const [guides, setGuides] = useState([]);
  const [status, setStatus] = useState('loading');

  const load = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    guidesAdminApi
      .listGuides()
      .then((data) => {
        if (cancelled) return;
        setGuides(data);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(load, [load]);
  const saved = location.state?.saved;

  return (
    <div>
      <div className="admin-heading">
        <h1>Guides</h1>
        {status === 'ready' && <span className="admin-count">{guides.length} guides</span>}
      </div>
      {saved && (
        <p className="admin-note admin-note--top" role="status">
          <strong>{saved} saved.</strong> Students see it the next time they open the guide.
        </p>
      )}

      <div className="admin-toolbar">
        <p className="admin-hint">
          Each task can have one step-by-step guide. Students start it from the task page.
        </p>
        <Link className="admin-btn" to="/admin/guides/new">
          <PlusIcon />
          New guide
        </Link>
      </div>

      {status === 'loading' && <Loader label="Loading guides…" />}
      {status === 'error' && (
        <div className="admin-error">
          <p role="alert">Could not load guides.</p>
          <button type="button" className="admin-btn admin-btn--light" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {status === 'ready' && (
        <div className="admin-card">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Guide</th>
                <th>Task</th>
                <th>Steps</th>
                <th>Active</th>
                <th>Last saved</th>
                <th>
                  <span className="visually-hidden">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {guides.map((g) => (
                <GuideRow key={g.id} guide={g} />
              ))}
            </tbody>
          </table>
          {guides.length === 0 && <p className="admin-empty">No guides yet.</p>}
        </div>
      )}
    </div>
  );
}
