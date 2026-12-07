import { Link } from 'react-router-dom';

/*
 * #179: the pieces every admin list page had its own copy of: the stat cards, the search box and the
 * filter drop-downs. Kept in src/admin, not src/components, so the shared components folder does
 * not grow (God component). Nothing here imports src/components either: src/api uses src/admin's
 * helpers, so that would close an admin -> components -> api -> admin loop (Cyclic dependency).
 * The pages pass the search icon in.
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

/** The page title with its count, then the stat cards; both only once the list has loaded. */
export function AdminListHeader({ title, count, ready, stats }) {
  return (
    <>
      <div className="admin-heading">
        <h1>{title}</h1>
        {ready && <span className="admin-count">{count}</span>}
      </div>
      {ready && <AdminStats stats={stats} />}
    </>
  );
}

/** The search box; label is both its placeholder and its accessible name. icon is <SearchIcon />. */
export function AdminSearch({ icon, label, value, onChange }) {
  return (
    <div className="admin-search">
      {icon}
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

/** A Yes / No pill; dot adds the status dot (Active, Verified), without it it is a plain flag. */
export function YesNoPill({ on, dot = true }) {
  const kind = on ? 'admin-pill--on' : 'admin-pill--off';
  return <span className={dot ? `admin-pill admin-pill--dot ${kind}` : `admin-pill ${kind}`}>{on ? 'Yes' : 'No'}</span>;
}

/** When a row was last verified, or a "Not yet" pill. */
export function VerifiedDate({ value, format }) {
  return value ? format(value) : <span className="admin-pill admin-pill--dot admin-pill--off">Not yet</span>;
}

/** The row's Edit link; icon is <PencilIcon />. */
export function EditLink({ to, icon }) {
  return (
    <Link className="admin-edit" to={to}>
      {icon}
      Edit
    </Link>
  );
}

/** After a save, "<name> saved." and when students see it (`note`); nothing otherwise. */
export function SavedNote({ saved, note }) {
  if (!saved) return null;
  return (
    <p className="admin-note admin-note--top" role="status">
      <strong>{saved} saved.</strong>
      {` ${note}`}
    </p>
  );
}

/** What a page or list says when it could not load, with Retry. */
export function LoadError({ message, onRetry }) {
  return (
    <div className="admin-error">
      <p role="alert">{message}</p>
      <button type="button" className="admin-btn admin-btn--light" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

/** While loading, the page's own loader; after a failed load, the error with Retry; else nothing. */
export function LoadState({ status, loader, error, onRetry }) {
  if (status === 'loading') return loader;
  return status === 'error' ? <LoadError message={error} onRetry={onRetry} /> : null;
}

/** Under an empty table: nothing at all yet, or nothing that matches the search. */
export function EmptyNote({ total, noun }) {
  return (
    <p className="admin-empty">{total === 0 ? `No ${noun} yet.` : `No ${noun} match your search.`}</p>
  );
}
