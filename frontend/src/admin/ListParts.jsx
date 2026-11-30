import { SearchIcon } from '../components/AdminIcons';

/*
 * #179: the pieces every admin list page had its own copy of: the stat cards, the search box and the
 * filter drop-downs. Kept in src/admin, not src/components, so the shared components folder does
 * not grow (God component).
 */

/** The row of stat cards: each stat is {key, icon, tone, label, value, hint}. */
export function AdminStats({ stats }) {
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

/** The search box; label is both its placeholder and its accessible name. */
export function AdminSearch({ label, value, onChange }) {
  return (
    <div className="admin-search">
      <SearchIcon />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** A labelled drop-down of {value, label} options; allLabel adds a first "" option (no filter). */
export function OptionsFilter({ label, value, onChange, options, allLabel }) {
  return (
    <label className="admin-filter">
      {label}
      <select className="admin-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {allLabel && <option value="">{allLabel}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The Status drop-down: 'all', 'active' or 'off' (see matchesStatus in filters.js). */
export function StatusFilter({ value, onChange }) {
  return (
    <select
      className="admin-select"
      aria-label="Status"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="all">Active and turned off</option>
      <option value="active">Active only</option>
      <option value="off">Turned off only</option>
    </select>
  );
}
