import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  CheckCircleIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
} from '../components/AdminIcons';
import { tasksAdminApi } from '../api';
import { CATEGORIES, categoryLabel, groupLabel } from '../api/httpTasksAdminApi';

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

export default function AdminTasksPage() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');

  useEffect(() => {
    let cancelled = false;
    tasksAdminApi
      .listTasks()
      .then((data) => {
        if (!cancelled) setTasks(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the tasks.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = search.trim().toLowerCase();
  const visible = tasks.filter(
    (t) =>
      (!q ||
        t.title.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.short_description.toLowerCase().includes(q)) &&
      (!category || t.category === category) &&
      (status === 'all' || (status === 'active') === t.is_active),
  );

  // The categories in use, plus the usual ones, so the filter always offers something to pick.
  const categories = [...new Set([...CATEGORIES.map((c) => c.value), ...tasks.map((t) => t.category)])];

  // The three cards only count the tasks already loaded; nothing extra is stored or fetched.
  const total = tasks.length;
  const active = tasks.filter((t) => t.is_active).length;
  const unverified = tasks.filter((t) => t.is_active && !t.last_verified_at).length;
  const stats = [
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

  return (
    <div>
      <div className="admin-heading">
        <h1>Tasks</h1>
        {!loading && !error && <span className="admin-count">{total} in the library</span>}
      </div>

      {!loading && !error && (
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
      )}

      <div className="admin-toolbar">
        <div className="admin-filters">
          <div className="admin-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search tasks"
              aria-label="Search tasks"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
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
          <select
            className="admin-select"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Active and turned off</option>
            <option value="active">Active only</option>
            <option value="off">Turned off only</option>
          </select>
        </div>
        <Link className="admin-btn" to="/admin/tasks/new">
          <PlusIcon />
          Add task
        </Link>
      </div>

      {loading && <Loader label="Loading tasks…" />}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && (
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
              {visible.map((t) => (
                <tr key={t.id}>
                  <td>
                    <span className="admin-name">
                      <span className={`admin-avatar admin-tone--${GROUP_TONES[t.priority_group] ?? 'neutral'}`}>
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
                    <span className={`admin-pill admin-tone--${GROUP_TONES[t.priority_group] ?? 'neutral'}`}>
                      {groupLabel(t.priority_group)}
                    </span>
                  </td>
                  <td>{deadlineText(t)}</td>
                  <td>
                    {t.last_verified_at ? (
                      formatDate(t.last_verified_at)
                    ) : (
                      <span className="admin-pill admin-pill--dot admin-pill--off">Not yet</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`admin-pill admin-pill--dot ${t.is_active ? 'admin-pill--on' : 'admin-pill--off'}`}
                    >
                      {t.is_active ? 'Yes' : 'No'}
                    </span>
                  </td>
                  <td>
                    <Link className="admin-edit" to={`/admin/tasks/${t.id}`}>
                      <PencilIcon />
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <p className="admin-empty">
              {total === 0 ? 'No tasks yet.' : 'No tasks match your search.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
