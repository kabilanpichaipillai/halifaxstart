import { useState } from 'react';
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
} from './AdminIcons';
import { ORG_TYPES, organisationsAdminApi } from '../admin-api';
import {
  AdminListHeader,
  AdminSearch,
  EditLink,
  EmptyNote,
  YesNoPill,
} from '../admin/ListParts';
import { matchesText } from '../admin/filters';
import { useAdminList } from '../admin/useAdminList';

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

const loadOrganisations = () => organisationsAdminApi.listOrganisations();

// The three cards only count the organisations already loaded; nothing extra is stored or fetched.
function organisationStats(orgs) {
  const total = orgs.length;
  const verified = orgs.filter((o) => o.is_verified).length;
  const schoolsCovered = new Set(orgs.map((o) => o.school_id)).size;
  return [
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
}

function OrganisationRow({ org: o }) {
  const badge = TYPE_BADGES[o.type] ?? OTHER_BADGE;
  return (
    <tr>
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
        <YesNoPill on={o.is_verified} />
      </td>
      <td>
        <EditLink to={`/admin/organisations/${o.id}`} icon={<PencilIcon />} />
      </td>
    </tr>
  );
}

function OrganisationsTable({ orgs, total }) {
  return (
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
          {orgs.map((o) => (
            <OrganisationRow key={o.id} org={o} />
          ))}
        </tbody>
      </table>
      {orgs.length === 0 && <EmptyNote total={total} noun="organisations" />}
    </div>
  );
}

export default function AdminOrganisationsPage() {
  const { data: orgs, loading, error, ready } = useAdminList(loadOrganisations, 'Could not load organisations.');
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const visible = orgs.filter((o) => matchesText(q, o.name, o.school_name ?? ''));

  return (
    <div>
      <AdminListHeader
        title="Organisations"
        count={`${orgs.length} configured`}
        ready={ready}
        stats={organisationStats(orgs)}
      />
      <div className="admin-toolbar">
        <AdminSearch icon={<SearchIcon />} label="Search organisations" value={search} onChange={setSearch} />
        <Link className="admin-btn" to="/admin/organisations/new">
          <PlusIcon />
          Add organisation
        </Link>
      </div>
      {loading && <Loader label="Loading organisations…" />}
      {error && <p role="alert">{error}</p>}
      {ready && <OrganisationsTable orgs={visible} total={orgs.length} />}
    </div>
  );
}
