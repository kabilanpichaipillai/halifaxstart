import { useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from './AdminIcons';
import { matchesChoice, matchesStatus, matchesText } from '../admin/filters';
import { CATEGORIES, categoryLabel, groupLabel, tasksAdminApi } from '../admin-api';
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

// #58/#121: admin list of the task library. A task is turned off, never deleted.
const GROUP_TONES = { do_now: 'warn', do_soon: 'info', explore: 'brand', later: 'neutral' };

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

// Only the date part: a fixed deadline is stored as a calendar date, not a moment in time.
function formatDay(value) {
  const [year, month, day] = value.split('-').map(Number);
  return formatDate(new Date(year, month - 1, day));
}

export function deadlineText(task) {
  if (task.deadline_type === 'fixed_date' && task.fixed_deadline_date) {
    return formatDay(task.fixed_deadline_date);
  }
  if (task.deadline_type === 'arrival_relative') {
    const days = task.deadline_days_offset;
    if (days === 0) return 'On arrival';
    return days > 0 ? `${days} days after arrival` : `${-days} days before arrival`;
  }
  return 'None';
}

const loadTasks = () => tasksAdminApi.listTasks();

// The three cards only count the tasks already loaded; nothing extra is stored or fetched.
function taskStats(tasks) {
  const total = tasks.length;
  const active = tasks.filter((t) => t.is_active).length;
  const unverified = tasks.filter((t) => t.is_active && !t.last_verified_at).length;
  return [
    {
      key: 'total',
      icon: <ListIcon />,
      tone: 'info',
      label: 'Total tasks',
      value: String(total),
      hint: 'Active and turned off',
    },
    {
      key: 'active',
      icon: <CheckCircleIcon />,
      tone: 'good',
      label: 'Active tasks',
      value: `${active} of ${total}`,
      hint: `${total - active} turned off`,
    },
    {
      key: 'unverified',
      icon: <ShieldIcon />,
      tone: 'warn',
      label: 'Not yet verified',
      value: String(unverified),
      hint: 'Active tasks to check against their source',
    },
  ];
}

function TaskFilters({ search, setSearch, category, setCategory, categories, status, setStatus }) {
  return (
    <div className="admin-toolbar">
      <div className="admin-filters">
        <AdminSearch icon={<SearchIcon />} label="Search tasks" value={search} onChange={setSearch} />
        <select
          className="admin-select"
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((value) => (
            <option key={value} value={value}>
              {categoryLabel(value)}
            </option>
          ))}
        </select>
        <StatusFilter value={status} onChange={setStatus} />
      </div>
      <Link className="admin-btn" to="/admin/tasks/new">
        <PlusIcon />
        Add task
      </Link>
    </div>
  );
}

function TaskRow({ task: t }) {
  const tone = GROUP_TONES[t.priority_group] ?? 'neutral';
  return (
    <tr>
      <td>
        <span className="admin-name">
          <span className={`admin-avatar admin-tone--${tone}`}>
            <ListIcon />
          </span>
          <span>
            {t.title}
            <span className="admin-sub">{t.slug}</span>
          </span>
        </span>
      </td>
      <td>{categoryLabel(t.category)}</td>
      <td>
        <span className={`admin-pill admin-tone--${tone}`}>{groupLabel(t.priority_group)}</span>
      </td>
      <td>{deadlineText(t)}</td>
      <td>
        <VerifiedDate value={t.last_verified_at} format={formatDate} />
      </td>
      <td>
        <YesNoPill on={t.is_active} />
      </td>
      <td>
        <EditLink to={`/admin/tasks/${t.id}`} icon={<PencilIcon />} />
      </td>
    </tr>
  );
}

function TasksTable({ tasks, total }) {
  return (
    <div className="admin-card">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Category</th>
            <th>Group</th>
            <th>Deadline</th>
            <th>Verified</th>
            <th>Active</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </tbody>
      </table>
      {tasks.length === 0 && <EmptyNote total={total} noun="tasks" />}
    </div>
  );
}

export default function AdminTasksPage() {
  const { data: tasks, loading, error, ready } = useAdminList(loadTasks, 'Could not load the tasks.');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');

  const q = search.trim().toLowerCase();
  const visible = tasks.filter(
    (t) =>
      matchesText(q, t.title, t.slug, t.short_description) &&
      matchesChoice(category, t.category) &&
      matchesStatus(t, status),
  );
  // The categories in use, plus the usual ones, so the filter always offers something to pick.
  const categories = [...new Set([...CATEGORIES.map((c) => c.value), ...tasks.map((t) => t.category)])];

  return (
    <div>
      <AdminListHeader
        title="Tasks"
        count={`${tasks.length} in the library`}
        ready={ready}
        stats={taskStats(tasks)}
      />
      <TaskFilters
        search={search}
        setSearch={setSearch}
        category={category}
        setCategory={setCategory}
        categories={categories}
        status={status}
        setStatus={setStatus}
      />
      {loading && <Loader label="Loading tasks…" />}
      {error && <p role="alert">{error}</p>}
      {ready && <TasksTable tasks={visible} total={tasks.length} />}
    </div>
  );
}
