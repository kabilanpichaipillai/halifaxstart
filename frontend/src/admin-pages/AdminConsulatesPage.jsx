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
} from './AdminIcons';
import { consulatesAdminApi } from '../admin-api';
import {
  formatAdminDate,
  SHOW_OPTIONS,
  SORT_OPTIONS,
  visibleConsulates,
} from '../admin/consulates';
import { AdminSearch, AdminStats, EmptyNote, LoadState, OptionsFilter, SavedNote } from '../admin/ListParts';

function Stats({ consulates }) {
  const total = consulates.length;
  const shown = consulates.filter((c) => c.is_active).length;
  const verified = consulates.filter((c) => c.last_verified_at).length;
  const stats = [
    {
      key: 'total',
      icon: <GlobeIcon />,
      tone: 'info',
      label: 'Countries',
      value: String(total),
      hint: 'Shown and turned off',
    },
    {
      key: 'shown',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Shown to students',
      value: `${shown} of ${total}`,
      hint: 'Others get the Government of Canada directory',
    },
    {
      key: 'verified',
      icon: <CheckCircleIcon />,
      tone: 'warn',
      label: 'Verified by an admin',
      value: `${verified} of ${total}`,
      hint: `${total - verified} never checked`,
    },
  ];
  return (
    <AdminStats stats={stats} />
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

function ConsulatesTable({ rows, total }) {
  return (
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
      {rows.length === 0 && <EmptyNote total={total} noun="consulates" />}
    </div>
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
  const ready = status === 'ready';

  return (
    <div>
      <div className="admin-heading">
        <h1>Consulates</h1>
        {ready && <span className="admin-count">{consulates.length} countries</span>}
      </div>
      <SavedNote
        saved={location.state?.saved}
        note="Students see the change the next time their Emergency page loads."
      />

      {ready && <Stats consulates={consulates} />}

      <div className="admin-toolbar admin-toolbar--wrap">
        <div className="admin-filters admin-filters--labelled">
          <AdminSearch icon={<SearchIcon />} label="Search consulates" value={query} onChange={setQuery} />
          <OptionsFilter label="Show" value={show} onChange={setShow} options={SHOW_OPTIONS} />
          <OptionsFilter label="Sort by" value={sort} onChange={setSort} options={SORT_OPTIONS} />
        </div>
        <Link className="admin-btn" to="/admin/consulates/new">
          <PlusIcon />
          Add consulate
        </Link>
      </div>

      <LoadState
        status={status}
        loader={<Loader label="Loading consulates…" />}
        error="Could not load consulates."
        onRetry={load}
      />

      {ready && <ConsulatesTable rows={rows} total={consulates.length} />}
    </div>
  );
}
