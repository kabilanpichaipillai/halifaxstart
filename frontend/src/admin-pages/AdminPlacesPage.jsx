import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from './AdminIcons';
import { placesAdminApi } from '../admin-api';
import { formatAdminDate } from '../admin/consulates';
import { SHOW_OPTIONS, SORT_OPTIONS, typeLabel, visiblePlaces } from '../admin/places';
import { PLACE_TYPES } from '../validation/place';
import { AdminSearch, AdminStats, OptionsFilter } from '../admin/ListParts';

function Stats({ places }) {
  const total = places.length;
  const active = places.filter((p) => p.is_active).length;
  const unverified = places.filter((p) => p.is_active && !p.last_verified_at).length;
  const stats = [
    {
      key: 'total',
      icon: <PinIcon />,
      tone: 'info',
      label: 'Places',
      value: String(total),
      hint: 'Active and turned off',
    },
    {
      key: 'active',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Active places',
      value: `${active} of ${total}`,
      hint: `${total - active} turned off`,
    },
    {
      key: 'unverified',
      icon: <ShieldIcon />,
      tone: 'warn',
      label: 'Not yet verified',
      value: String(unverified),
      hint: 'Active places to check',
    },
  ];
  return (
    <AdminStats stats={stats} />
  );
}

function PlaceRow({ place: p }) {
  return (
    <tr>
      <td>
        <span className="admin-name">{p.name}</span>
      </td>
      <td>{typeLabel(p.type)}</td>
      <td>{p.address}</td>
      <td>
        {p.typical_wait_minutes == null ? (
          <span className="admin-muted">–</span>
        ) : (
          `${p.typical_wait_minutes} min`
        )}
      </td>
      <td>{formatAdminDate(p.last_verified_at) ?? <span className="admin-muted">Never</span>}</td>
      <td>
        <span className={`admin-pill admin-pill--dot ${p.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}>
          {p.is_active ? 'Yes' : 'No'}
        </span>
      </td>
      <td>
        <Link className="admin-edit" to={`/admin/places/${p.id}`} aria-label={`Edit ${p.name}`}>
          <PencilIcon />
          Edit
        </Link>
      </td>
    </tr>
  );
}

/** #56 (A2): every place tasks can point to, with search, filters and sort. */
export default function AdminPlacesPage() {
  const location = useLocation();
  const [places, setPlaces] = useState([]);
  const [status, setStatus] = useState('loading');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('name');

  const load = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    placesAdminApi
      .listPlaces()
      .then((data) => {
        if (cancelled) return;
        setPlaces(data);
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

  const rows = visiblePlaces(places, { query, type, show, sort });
  const saved = location.state?.saved;

  return (
    <div>
      <div className="admin-heading">
        <h1>Places</h1>
        {status === 'ready' && <span className="admin-count">{places.length} places</span>}
      </div>
      {saved && (
        <p className="admin-note admin-note--top" role="status">
          <strong>{saved} saved.</strong> Tasks that point to it show the change straight away.
        </p>
      )}

      {status === 'ready' && <Stats places={places} />}

      <div className="admin-toolbar admin-toolbar--wrap">
        <div className="admin-filters admin-filters--labelled">
          <AdminSearch icon={<SearchIcon />} label="Search places" value={query} onChange={setQuery} />
          <OptionsFilter label="Type" value={type} onChange={setType} options={PLACE_TYPES} allLabel="All types" />
          <OptionsFilter label="Show" value={show} onChange={setShow} options={SHOW_OPTIONS} />
          <OptionsFilter label="Sort by" value={sort} onChange={setSort} options={SORT_OPTIONS} />
        </div>
        <Link className="admin-btn" to="/admin/places/new">
          <PlusIcon />
          Add place
        </Link>
      </div>

      {status === 'loading' && <Loader label="Loading places…" />}
      {status === 'error' && (
        <div className="admin-error">
          <p role="alert">Could not load places.</p>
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
                <th>Place</th>
                <th>Type</th>
                <th>Address</th>
                <th>Typical wait</th>
                <th>Last verified</th>
                <th>Active</th>
                <th>
                  <span className="visually-hidden">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <PlaceRow key={p.id} place={p} />
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="admin-empty">
              {places.length === 0 ? 'No places yet.' : 'No places match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
