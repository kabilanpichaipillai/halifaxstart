import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { PlusIcon } from './AdminIcons';
import { ApiError } from '../api';
import { placesAdminApi, schoolsAdminApi } from '../admin-api';
import { formatAdminDate } from '../admin/consulates';
import {
  DAYS,
  MAX_PERIODS_PER_DAY,
  PLACE_TYPES,
  toPlacePayload,
  validatePlace,
} from '../validation/place';
import { AdminTextField, SaveActions, SchoolChecks } from '../admin/FormParts';
import { UNPROCESSABLE } from '../api/statusCodes';

// #56 (A2): add or edit one place. A place is turned off, never deleted.
const EMPTY = {
  name: '',
  type: '',
  address: '',
  phone: '',
  website: '',
  typical_wait_minutes: '',
  notes: '',
  operating_hours: Object.fromEntries(DAYS.map(({ key }) => [key, []])),
  holiday_closures: [],
  school_ids: [],
};
const TEXT_FIELDS = [
  { name: 'name', label: 'Name' },
  { name: 'address', label: 'Address', hint: 'The full street address, with the postal code' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'website', label: 'Website', type: 'url', hint: 'Starts with https://' },
];
const NETWORK_ERROR = "We couldn't save that. Please try again.";
const WEEKDAYS_AFTER_MONDAY = ['tue', 'wed', 'thu', 'fri'];

function toForm(place) {
  return {
    name: place.name,
    type: place.type,
    address: place.address ?? '',
    phone: place.phone ?? '',
    website: place.website ?? '',
    typical_wait_minutes: place.typical_wait_minutes ?? '',
    notes: place.notes ?? '',
    operating_hours: Object.fromEntries(
      DAYS.map(({ key }) => [key, (place.operating_hours?.[key] ?? []).map((p) => ({ ...p }))]),
    ),
    holiday_closures: (place.holiday_closures ?? []).map((c) => ({ ...c })),
    school_ids: place.school_ids ?? [],
  };
}

function saveErrorMessage(error) {
  if (!(error instanceof ApiError)) return NETWORK_ERROR;
  // 'Request failed' is ApiError's default: the server sent no message of its own.
  const ownMessage = error.message !== 'Request failed';
  if (error.status === UNPROCESSABLE) return ownMessage ? error.message : 'Check the details and try again.';
  return ownMessage ? error.message : NETWORK_ERROR;
}

function SavedBy({ place }) {
  const verified = formatAdminDate(place.last_verified_at);
  const saved = formatAdminDate(place.updated_at);
  return (
    <p className="admin-meta">
      <span>Last verified: {verified ?? 'never'}</span>
      {saved && (
        <span>
          Last saved {saved}
          {place.updated_by_email && ` by ${place.updated_by_email}`}
        </span>
      )}
    </p>
  );
}

function HoursEditor({ hours, error, onChange }) {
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

function HolidaysEditor({ closures, error, onChange }) {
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
function ShownToTasks({ place, busy, onToggle }) {
  return (
    <section className="admin-panel admin-panel--spaced" aria-labelledby="place-shown">
      <h2 id="place-shown" className="admin-panel__title">
        {place.is_active ? 'Active' : 'Turned off'}
      </h2>
      <p>
        Turning it off stops new tasks being linked to it. Tasks linked to it keep it.
      </p>
      <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={onToggle}>
        {place.is_active ? 'Turn off' : 'Turn on'}
      </button>
    </section>
  );
}

function usePlace(id) {
  const [state, setState] = useState({ status: id ? 'loading' : 'ready', place: null, schools: [] });

  const load = useCallback(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading', place: null }));
    Promise.all([id ? placesAdminApi.listPlaces() : [], schoolsAdminApi.listSchools()])
      .then(([all, schools]) => {
        if (cancelled) return;
        const found = id ? all.find((p) => String(p.id) === id) : null;
        setState({ status: id && !found ? 'not_found' : 'ready', place: found ?? null, schools });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', place: null, schools: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(load, [load]);
  const setPlace = (place) => setState((s) => ({ ...s, status: 'ready', place }));
  return { ...state, retry: load, setPlace };
}

function PlaceForm({ place, schools, onPlaceChange }) {
  const isNew = place === null;
  const navigate = useNavigate();
  const [form, setForm] = useState(() => (place ? toForm(place) : EMPTY));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function save(markVerified) {
    const found = validatePlace(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;

    setBusy(true);
    const body = toPlacePayload(form);
    try {
      if (isNew) {
        await placesAdminApi.createPlace(body);
      } else {
        await placesAdminApi.updatePlace(place.id, { ...body, mark_verified: markVerified });
      }
      navigate('/admin/places', { state: { saved: body.name } });
    } catch (error) {
      setFormError(saveErrorMessage(error));
      setBusy(false);
    }
  }

  async function toggleActive() {
    setBusy(true);
    setFormError('');
    try {
      onPlaceChange(await placesAdminApi.setPlaceActive(place.id, !place.is_active));
    } catch (error) {
      setFormError(saveErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  // A school that was switched off still shows on a place that already uses it.
  const schoolChoices = schools.filter((s) => s.is_active || form.school_ids.includes(s.id));

  return (
    <div>
      <h1>{isNew ? 'Add place' : place.name}</h1>
      {!isNew && <SavedBy place={place} />}
      <form
        className="admin-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        {TEXT_FIELDS.slice(0, 1).map((field) => (
          <AdminTextField
            idPrefix="place"
            key={field.name}
            field={field}
            value={form[field.name]}
            error={errors[field.name]}
            onChange={setField}
          />
        ))}

        <div className="admin-field">
          <label htmlFor="place-type">Type</label>
          <select
            id="place-type"
            value={form.type}
            aria-invalid={errors.type ? true : undefined}
            onChange={(e) => setField('type', e.target.value)}
          >
            <option value="">Choose a type</option>
            {PLACE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          {errors.type && <span role="alert">{errors.type}</span>}
        </div>

        {TEXT_FIELDS.slice(1).map((field) => (
          <AdminTextField
            idPrefix="place"
            key={field.name}
            field={field}
            value={form[field.name]}
            error={errors[field.name]}
            onChange={setField}
          />
        ))}

        <div className="admin-field">
          <label htmlFor="place-wait">Typical wait (minutes)</label>
          <input
            id="place-wait"
            type="number"
            min="0"
            value={form.typical_wait_minutes}
            aria-invalid={errors.typical_wait_minutes ? true : undefined}
            onChange={(e) => setField('typical_wait_minutes', e.target.value)}
          />
          {errors.typical_wait_minutes && <span role="alert">{errors.typical_wait_minutes}</span>}
        </div>

        <div className="admin-field">
          <label htmlFor="place-notes">Notes (optional)</label>
          <textarea
            id="place-notes"
            rows={3}
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
          />
          {errors.notes && <span role="alert">{errors.notes}</span>}
        </div>

        <HoursEditor
          hours={form.operating_hours}
          error={errors.hours}
          onChange={(hours) => setField('operating_hours', hours)}
        />
        <HolidaysEditor
          closures={form.holiday_closures}
          error={errors.holidays}
          onChange={(closures) => setField('holiday_closures', closures)}
        />

        <SchoolChecks
          schools={schoolChoices}
          selected={form.school_ids}
          onChange={(ids) => setField('school_ids', ids)}
          hint="Leave all unticked to show the place to every school."
        />

        {formError && <p role="alert">{formError}</p>}

        <SaveActions busy={busy} isNew={isNew} onVerify={() => save(true)} cancelTo="/admin/places" />
      </form>

      {!isNew && <ShownToTasks place={place} busy={busy} onToggle={toggleActive} />}
    </div>
  );
}

/** #56 (A2): /admin/places/new adds one; /admin/places/<id> edits it. */
export default function AdminPlaceFormPage() {
  const { id } = useParams(); // undefined on /admin/places/new
  const { status, place, schools, retry, setPlace } = usePlace(id);

  const back = (
    <Link className="admin-back" to="/admin/places">
      <span aria-hidden="true">‹&nbsp;</span>All places
    </Link>
  );

  if (status === 'loading') return <Loader label="Loading the place…" />;
  if (status === 'not_found') {
    return (
      <div>
        {back}
        <p>Place not found.</p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div>
        {back}
        <div className="admin-error">
          <p role="alert">Could not load the place.</p>
          <button type="button" className="admin-btn admin-btn--light" onClick={retry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {back}
      <PlaceForm place={place} schools={schools} onPlaceChange={setPlace} />
    </div>
  );
}
