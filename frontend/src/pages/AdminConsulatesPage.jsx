import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  GlobeIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
} from '../components/AdminIcons';
import { consulatesAdminApi } from '../api';
import {
  formatAdminDate,
  SHOW_OPTIONS,
  SORT_OPTIONS,
  visibleConsulates,
} from '../admin/consulates';

function Stats({ consulates }) {
  const total = consulates.length;
  const shown = consulates.filter((c) => c.is_active).length;
  const verified = consulates.filter((c) => c.last_verified_at).length;
  const stats = [
    { key: 'total', icon: <GlobeIcon />, tone: 'info', label: 'Countries', value: String(total), hint: 'Shown and turned off' },
    { key: 'shown', icon: <CheckCircleIcon />, tone: 'good', label: 'Shown to students', value: `${shown} of ${total}`, hint: 'Others get the Government of Canada directory' },
    { key: 'verified', icon: <CheckCircleIcon />, tone: 'warn', label: 'Verified by an admin', value: `${verified} of ${total}`, hint: `${total - verified} never checked` },
  ];
  return (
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
  );
}

function ConsulateRow({ consulate: c }) {
  return (
    <tr>
      <td>
        <span className="admin-name">{c.country_name}</span>
      </td>
      <td>{c.office_name}</td>
      <td>
        <span className="admin-city">
          <PinIcon />
          {c.city}
        </span>
      </td>
      <td>{c.phone}</td>
      <td>{formatAdminDate(c.last_verified_at) ?? <span className="admin-muted">Never</span>}</td>
      <td>
        <span className={`admin-pill admin-pill--dot ${c.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}>
          {c.is_active ? 'Yes' : 'No'}
        </span>
      </td>
      <td>
        <Link
          className="admin-edit"
          to={`/admin/consulates/${c.country_code.toLowerCase()}`}
          aria-label={`Edit ${c.country_name}`}
        >
          <PencilIcon />
          Edit
        </Link>
      </td>
    </tr>
  );
}

/** #64 (A4): every consulate the Emergency page can show, with search, filter and sort. */
export default function AdminConsulatesPage() {
  const location = useLocation();
  const [consulates, setConsulates] = useState([]);
  const [status, setStatus] = useState('loading');
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('country');

  const load = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    consulatesAdminApi
      .listConsulates()
      .then((data) => {
        if (cancelled) return;
        setConsulates(data);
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

  const rows = visibleConsulates(consulates, { query, show, sort });
  const saved = location.state?.saved;

  return (
    <div>
      <div className="admin-heading">
        <h1>Consulates</h1>
        {status === 'ready' && <span className="admin-count">{consulates.length} countries</span>}
      </div>
      {saved && (
        <p className="admin-note admin-note--top" role="status">
          <strong>{saved} saved.</strong> Students see the change the next time their Emergency
          page loads.
        </p>
      )}

      {status === 'ready' && <Stats consulates={consulates} />}

      <div className="admin-toolbar admin-toolbar--wrap">
        <div className="admin-filters admin-filters--labelled">
          <div className="admin-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search consulates"
              aria-label="Search consulates"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <label className="admin-filter">
            Show
            <select className="admin-select" value={show} onChange={(e) => setShow(e.target.value)}>
              {SHOW_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-filter">
            Sort by
            <select className="admin-select" value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Link className="admin-btn" to="/admin/consulates/new">
          <PlusIcon />
          Add consulate
        </Link>
      </div>

      {status === 'loading' && <Loader label="Loading consulates…" />}
      {status === 'error' && (
        <div className="admin-error">
          <p role="alert">Could not load consulates.</p>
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
                <th>Country</th>
                <th>Office</th>
                <th>City</th>
                <th>Phone</th>
                <th>Last verified</th>
                <th>Shown to students</th>
                <th>
                  <span className="visually-hidden">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <ConsulateRow key={c.id} consulate={c} />
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="admin-empty">
              {consulates.length === 0 ? 'No consulates yet.' : 'No consulates match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
