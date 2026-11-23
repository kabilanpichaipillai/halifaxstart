import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import COUNTRIES from '../data/countries.json';
import CountryCombobox from '../components/CountryCombobox';
import Loader from '../components/Loader';
import { ApiError, consulatesAdminApi } from '../api';
import { formatAdminDate } from '../admin/consulates';
import { validateConsulate } from '../validation/consulate';

// #64 (A4): add or edit one consulate. The country is picked once and never changes, because the
// seed would otherwise add the old country back.
const EMPTY = {
  country_code: '',
  office_name: '',
  city: '',
  address: '',
  phone: '',
  email: '',
  official_url: '',
};
const DETAIL_FIELDS = [
  { name: 'office_name', label: 'Office name', hint: 'e.g. High Commission of India' },
  { name: 'city', label: 'City' },
  { name: 'address', label: 'Address', hint: 'The full street address, with the postal code' },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'email', label: 'Email (optional)', type: 'email' },
  { name: 'official_url', label: 'Website', type: 'url', hint: 'Starts with https://' },
];
const NETWORK_ERROR = "We couldn't save that. Please try again.";

function toForm(consulate) {
  return Object.fromEntries(Object.keys(EMPTY).map((key) => [key, consulate[key] ?? '']));
}

function toDetails(form) {
  const trimmed = Object.fromEntries(
    DETAIL_FIELDS.map(({ name }) => [name, form[name].trim()]),
  );
  return { ...trimmed, email: trimmed.email || null };
}

function saveErrorMessage(error) {
  if (!(error instanceof ApiError)) return NETWORK_ERROR;
  if (error.status === 422) return 'Check the details and try again.';
  return error.message === 'Request failed' ? NETWORK_ERROR : error.message;
}

function DetailField({ field, value, error, onChange }) {
  const id = `consulate-${field.name}`;
  const describedBy = [error && `${id}-error`, field.hint && `${id}-hint`].filter(Boolean);
  return (
    <div className="admin-field">
      <label htmlFor={id}>{field.label}</label>
      <input
        id={id}
        type={field.type ?? 'text'}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy.join(' ') || undefined}
        onChange={(e) => onChange(field.name, e.target.value)}
      />
      {field.hint && (
        <span id={`${id}-hint`} className="admin-hint">
          {field.hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function SavedBy({ consulate }) {
  const verified = formatAdminDate(consulate.last_verified_at);
  const saved = formatAdminDate(consulate.updated_at);
  return (
    <p className="admin-meta">
      <span>Last verified: {verified ?? 'never'}</span>
      {saved && (
        <span>
          Last saved {saved}
          {consulate.updated_by_email && ` by ${consulate.updated_by_email}`}
        </span>
      )}
    </p>
  );
}

// Turning a consulate off is its own action, so unsaved edits in the form are kept.
function ShownToStudents({ consulate, busy, onToggle }) {
  return (
    <section className="admin-panel admin-panel--spaced" aria-labelledby="consulate-shown">
      <h2 id="consulate-shown" className="admin-panel__title">
        {consulate.is_active ? 'Shown to students' : 'Turned off'}
      </h2>
      <p>
        {consulate.is_active
          ? `Students from ${consulate.country_name} see this on their Emergency page.`
          : `Students from ${consulate.country_name} get the Government of Canada directory link instead.`}
      </p>
      <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={onToggle}>
        {consulate.is_active ? 'Turn off' : 'Turn on'}
      </button>
    </section>
  );
}

function useConsulate(countryCode) {
  const [state, setState] = useState({ status: countryCode ? 'loading' : 'ready', consulate: null });

  const load = useCallback(() => {
    if (!countryCode) return undefined;
    let cancelled = false;
    setState({ status: 'loading', consulate: null });
    consulatesAdminApi
      .listConsulates()
      .then((all) => {
        if (cancelled) return;
        const found = all.find((c) => c.country_code === countryCode.toUpperCase());
        setState({ status: found ? 'ready' : 'not_found', consulate: found ?? null });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', consulate: null });
      });
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  useEffect(load, [load]);
  const setConsulate = (consulate) => setState({ status: 'ready', consulate });
  return { ...state, retry: load, setConsulate };
}

/** #64 (A4): /admin/consulates/new adds one; /admin/consulates/<country code> edits it. */
export default function AdminConsulateFormPage() {
  const { countryCode } = useParams(); // undefined on /admin/consulates/new
  const isNew = countryCode === undefined;
  const navigate = useNavigate();
  const { status, consulate, retry, setConsulate } = useConsulate(countryCode);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (consulate) setForm((current) => (current === EMPTY ? toForm(consulate) : current));
  }, [consulate]);

  function setField(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function save(markVerified) {
    const found = validateConsulate(isNew ? form : { ...form, country_code: consulate.country_code });
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      if (isNew) {
        const country = COUNTRIES.find((c) => c.code === form.country_code);
        await consulatesAdminApi.createConsulate({
          country_code: country.code,
          country_name: country.name,
          ...toDetails(form),
        });
        navigate('/admin/consulates', { state: { saved: country.name } });
      } else {
        await consulatesAdminApi.updateConsulate(consulate.id, {
          ...toDetails(form),
          mark_verified: markVerified,
        });
        navigate('/admin/consulates', { state: { saved: consulate.country_name } });
      }
    } catch (error) {
      setFormError(saveErrorMessage(error));
      setBusy(false);
    }
  }

  async function toggleActive() {
    setBusy(true);
    setFormError('');
    try {
      setConsulate(await consulatesAdminApi.setConsulateActive(consulate.id, !consulate.is_active));
    } catch (error) {
      setFormError(saveErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link className="admin-back" to="/admin/consulates">
      <span aria-hidden="true">‹&nbsp;</span>All consulates
    </Link>
  );

  if (status === 'loading') return <Loader label="Loading the consulate…" />;
  if (status === 'not_found') {
    return (
      <div>
        {back}
        <p>Consulate not found.</p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div>
        {back}
        <div className="admin-error">
          <p role="alert">Could not load the consulate.</p>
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
      <h1>{isNew ? 'Add consulate' : consulate.country_name}</h1>
      {!isNew && <SavedBy consulate={consulate} />}

      <form
        className="admin-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        {isNew && (
          <div>
            <CountryCombobox
              id="consulate-country"
              label="Country"
              value={form.country_code}
              onChange={(code) => setField('country_code', code)}
            />
            {errors.country_code && <span role="alert">{errors.country_code}</span>}
          </div>
        )}
        {DETAIL_FIELDS.map((field) => (
          <DetailField
            key={field.name}
            field={field}
            value={form[field.name]}
            error={errors[field.name]}
            onChange={setField}
          />
        ))}

        {formError && <p role="alert">{formError}</p>}

        <div className="admin-form__actions">
          <button type="submit" className="admin-btn" disabled={busy}>
            Save
          </button>
          {!isNew && (
            <button
              type="button"
              className="admin-btn"
              disabled={busy}
              onClick={() => save(true)}
            >
              Save &amp; mark verified
            </button>
          )}
          <Link to="/admin/consulates" className="admin-btn admin-btn--light">
            Cancel
          </Link>
        </div>
      </form>

      {!isNew && <ShownToStudents consulate={consulate} busy={busy} onToggle={toggleActive} />}
    </div>
  );
}
