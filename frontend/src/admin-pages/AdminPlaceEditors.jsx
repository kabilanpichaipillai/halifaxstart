import { PlusIcon } from './AdminIcons';
import { DAYS, MAX_PERIODS_PER_DAY } from '../validation/place';

// #180: the place editor's opening hours and holiday closures (from AdminPlaceFormPage.jsx, which
// was over 300 lines).
const WEEKDAYS_AFTER_MONDAY = ['tue', 'wed', 'thu', 'fri'];

export function HoursEditor({ hours, error, onChange }) {
  function setPeriods(day, periods) {
    onChange({ ...hours, [day]: periods });
  }
  function setTime(day, index, name, value) {
    setPeriods(
      day,
      hours[day].map((p, i) => (i === index ? { ...p, [name]: value } : p)),
    );
  }
  function copyMonday() {
    const next = { ...hours };
    WEEKDAYS_AFTER_MONDAY.forEach((day) => {
      next[day] = hours.mon.map((p) => ({ ...p }));
    });
    onChange(next);
  }

  return (
    <fieldset className="admin-checks">
      <legend>Opening hours</legend>
      <span className="admin-hint">Times are Halifax time. A day with no hours is closed.</span>
      {DAYS.map(({ key, label }) => (
        <div className="admin-hours-row" key={key}>
          <strong>{label}</strong>
          {hours[key].length === 0 && <span className="admin-muted">Closed</span>}
          {hours[key].map((period, index) => (
            <span className="admin-link-row" key={index}>
              <label>
                {`${label} period ${index + 1} opens`}
                <input
                  type="time"
                  value={period.opens}
                  onChange={(e) => setTime(key, index, 'opens', e.target.value)}
                />
              </label>
              <label>
                {`${label} period ${index + 1} closes`}
                <input
                  type="time"
                  value={period.closes}
                  onChange={(e) => setTime(key, index, 'closes', e.target.value)}
                />
              </label>
              <button
                type="button"
                className="admin-btn admin-btn--light"
                onClick={() => setPeriods(key, hours[key].filter((_, i) => i !== index))}
              >
                {`Remove ${label} period ${index + 1}`}
              </button>
            </span>
          ))}
          <button
            type="button"
            className="admin-btn admin-btn--light"
            disabled={hours[key].length >= MAX_PERIODS_PER_DAY}
            onClick={() => setPeriods(key, [...hours[key], { opens: '', closes: '' }])}
          >
            {`Add hours for ${label}`}
          </button>
          {key === 'mon' && (
            <button
              type="button"
              className="admin-btn admin-btn--light"
              disabled={hours.mon.length === 0}
              onClick={copyMonday}
            >
              Copy Monday to Tuesday to Friday
            </button>
          )}
        </div>
      ))}
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
}

export function HolidaysEditor({ closures, error, onChange }) {
  function setClosure(index, name, value) {
    onChange(closures.map((c, i) => (i === index ? { ...c, [name]: value } : c)));
  }
  return (
    <fieldset className="admin-checks">
      <legend>Holiday closures</legend>
      <span className="admin-hint">Days the place is closed even though it is usually open.</span>
      {closures.map((closure, index) => (
        <div className="admin-link-row" key={index}>
          <label>
            {`Holiday ${index + 1} date`}
            <input
              type="date"
              value={closure.date}
              onChange={(e) => setClosure(index, 'date', e.target.value)}
            />
          </label>
          <label>
            {`Holiday ${index + 1} name`}
            <input
              value={closure.name}
              onChange={(e) => setClosure(index, 'name', e.target.value)}
            />
          </label>
          <button
            type="button"
            className="admin-btn admin-btn--light"
            onClick={() => onChange(closures.filter((_, i) => i !== index))}
          >
            {`Remove holiday ${index + 1}`}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="admin-btn admin-btn--light"
        onClick={() => onChange([...closures, { date: '', name: '' }])}
      >
        <PlusIcon />
        Add holiday
      </button>
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
}

// Turning a place off is its own action, so unsaved edits in the form are kept.
