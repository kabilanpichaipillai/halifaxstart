import { useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from './AdminIcons';
import { matchesAudience, matchesChoice, matchesStatus, matchesText } from '../admin/filters';
import { emergencyAdminApi, schoolsAdminApi, sectionLabel, SECTIONS } from '../admin-api';
import {
  AdminListHeader,
  AdminSearch,
  EditLink,
  EmptyNote,
  StatusFilter,
  VerifiedDate,
  YesNoPill,
} from '../admin/ListParts';
import { useAdminList } from '../admin/useAdminList';

// A10, #118/#162: admin list of the numbers on the student Emergency page. A number is turned
// off, never deleted.
const SECTION_TONES = {
  emergency: 'warn',
  campus_security: 'info',
  mental_health: 'brand',
  health: 'good',
  police: 'neutral',
};

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const loadContacts = () => Promise.all([emergencyAdminApi.listContacts(), schoolsAdminApi.listSchools()]);

// The three cards only count the numbers already loaded; nothing extra is stored or fetched.
function contactStats(contacts) {
  const total = contacts.length;
  const active = contacts.filter((c) => c.is_active).length;
  const unverified = contacts.filter((c) => c.is_active && !c.last_verified_at).length;
  return [
    {
      key: 'total',
      icon: <PhoneIcon />,
      tone: 'info',
      label: 'Total numbers',
      value: String(total),
      hint: 'Active and turned off',
    },
    {
      key: 'active',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Active numbers',
      value: `${active} of ${total}`,
      hint: `${total - active} turned off`,
    },
    {
      key: 'unverified',
      icon: <ShieldIcon />,
      tone: 'warn',
      label: 'Not yet verified',
      value: String(unverified),
      hint: 'Active numbers to check before release',
    },
  ];
}

function ContactFilters({ filters, setFilter, schools }) {
  return (
    <div className="admin-toolbar">
      <div className="admin-filters">
        <AdminSearch
          icon={<SearchIcon />}
          label="Search numbers"
          value={filters.search}
          onChange={(value) => setFilter('search', value)}
        />
        <select
          className="admin-select"
          aria-label="Section"
          value={filters.section}
          onChange={(e) => setFilter('section', e.target.value)}
        >
          <option value="">All sections</option>
          {SECTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          className="admin-select"
          aria-label="Shows to"
          value={filters.audience}
          onChange={(e) => setFilter('audience', e.target.value)}
        >
          <option value="">All students and schools</option>
          <option value="everyone">Every student</option>
          {schools.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>
        <StatusFilter value={filters.status} onChange={(value) => setFilter('status', value)} />
      </div>
      <Link className="admin-btn" to="/admin/emergency/new">
        <PlusIcon />
        Add number
      </Link>
    </div>
  );
}

function ContactRow({ contact: c }) {
  const tone = SECTION_TONES[c.section] ?? 'neutral';
  return (
    <tr>
      <td>
        <span className="admin-name">
          <span className={`admin-avatar admin-tone--${tone}`}>
            <PhoneIcon />
          </span>
          <span>
            {c.name}
            <span className="admin-sub">{c.phone}</span>
          </span>
        </span>
      </td>
      <td>
        <span className={`admin-pill admin-tone--${tone}`}>{sectionLabel(c.section)}</span>
      </td>
      <td>{c.school_id === null ? 'Every student' : c.school_short_name}</td>
      <td>
        <VerifiedDate value={c.last_verified_at} format={formatDate} />
      </td>
      <td>
        <YesNoPill on={c.is_active} />
      </td>
      <td>
        <EditLink to={`/admin/emergency/${c.id}`} icon={<PencilIcon />} />
      </td>
    </tr>
  );
}

function ContactsTable({ contacts, total }) {
  return (
    <div className="admin-card">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Number</th>
            <th>Section</th>
            <th>Shows to</th>
            <th>Verified</th>
            <th>Active</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {contacts.map((c) => (
            <ContactRow key={c.id} contact={c} />
          ))}
        </tbody>
      </table>
      {contacts.length === 0 && <EmptyNote total={total} noun="numbers" />}
    </div>
  );
}

const NO_FILTERS = { search: '', section: '', audience: '', status: 'all' };

export default function AdminEmergencyPage() {
  const { data, loading, error, ready } = useAdminList(
    loadContacts,
    'Could not load the emergency numbers.',
    [[], []],
  );
  const [contacts, schools] = data;
  const [filters, setFilters] = useState(NO_FILTERS);
  const setFilter = (name, value) => setFilters((f) => ({ ...f, [name]: value }));

  const q = filters.search.trim().toLowerCase();
  const visible = contacts.filter(
    (c) =>
      matchesText(q, c.name, c.phone) &&
      matchesChoice(filters.section, c.section) &&
      matchesAudience(c, filters.audience) &&
      matchesStatus(c, filters.status),
  );

  return (
    <div>
      <AdminListHeader
        title="Emergency contacts"
        count={`${contacts.length} numbers`}
        ready={ready}
        stats={contactStats(contacts)}
      />
      <ContactFilters filters={filters} setFilter={setFilter} schools={schools} />
      {loading && <Loader label="Loading emergency numbers…" />}
      {error && <p role="alert">{error}</p>}
      {ready && <ContactsTable contacts={visible} total={contacts.length} />}
    </div>
  );
}
