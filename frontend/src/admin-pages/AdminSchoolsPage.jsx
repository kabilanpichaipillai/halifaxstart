import { useState } from 'react';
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
} from './AdminIcons';
import { schoolsAdminApi } from '../admin-api';
import {
  AdminListHeader,
  AdminSearch,
  EditLink,
  EmptyNote,
  YesNoPill,
} from '../admin/ListParts';
import { matchesText } from '../admin/filters';
import { useAdminList } from '../admin/useAdminList';
import { PERCENT } from '../utils/numbers';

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

const loadSchools = () => schoolsAdminApi.listSchools();

// The three cards only count the schools already loaded; nothing extra is stored or fetched.
function schoolStats(schools) {
  const total = schools.length;
  const active = schools.filter((s) => s.is_active).length;
  const withPass = schools.filter((s) => s.includes_transit_pass).length;
  const percent = (n) => (total ? Math.round((n / total) * PERCENT) : 0);
  return [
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
}

function SchoolRow({ school: s }) {
  const badge = badgeFor(s);
  return (
    <tr>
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
      <td>{s.website ? shortWebsite(s.website) : <span className="admin-muted">Unspecified</span>}</td>
      <td>
        <YesNoPill on={s.includes_transit_pass} dot={false} />
      </td>
      <td>
        <YesNoPill on={s.is_active} />
      </td>
      <td>
        <EditLink to={`/admin/schools/${s.short_name.toLowerCase()}`} icon={<PencilIcon />} />
      </td>
    </tr>
  );
}

function SchoolsTable({ schools, total }) {
  return (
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
          {schools.map((s) => (
            <SchoolRow key={s.id} school={s} />
          ))}
        </tbody>
      </table>
      {schools.length === 0 && <EmptyNote total={total} noun="schools" />}
    </div>
  );
}

export default function AdminSchoolsPage() {
  const { data: schools, loading, error, ready } = useAdminList(loadSchools, 'Could not load schools.');
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const visible = schools.filter((s) => matchesText(q, s.name, s.short_name));

  return (
    <div>
      <AdminListHeader
        title="Schools & organisations"
        count={`${schools.length} configured`}
        ready={ready}
        stats={schoolStats(schools)}
      />
      <div className="admin-toolbar">
        <AdminSearch icon={<SearchIcon />} label="Search schools" value={search} onChange={setSearch} />
        <Link className="admin-btn" to="/admin/schools/new">
          <PlusIcon />
          Add school
        </Link>
      </div>
      {loading && <Loader label="Loading schools…" />}
      {error && <p role="alert">{error}</p>}
      {ready && <SchoolsTable schools={visible} total={schools.length} />}
    </div>
  );
}
