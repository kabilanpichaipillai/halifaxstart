import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import COUNTRIES from '../data/countries.json';
import CountryCombobox from '../components/CountryCombobox';
import Loader from '../components/Loader';
import { ApiError } from '../api';
import { consulatesAdminApi } from '../admin-api';
import { formatAdminDate } from '../admin/consulates';
import { validateConsulate } from '../validation/consulate';
import { AdminTextField, SaveActions } from '../admin/FormParts';
import { UNPROCESSABLE } from '../api/statusCodes';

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
  if (error.status === UNPROCESSABLE) return 'Check the details and try again.';
  return error.message === 'Request failed' ? NETWORK_ERROR : error.message;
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
// Saves the form and returns the country's name for the list's "saved" note.
async function saveConsulate(form, consulate, markVerified) {
  if (!consulate) {
    const country = COUNTRIES.find((c) => c.code === form.country_code);
    await consulatesAdminApi.createConsulate({
      country_code: country.code,
      country_name: country.name,
      ...toDetails(form),
    });
    return country.name;
  }
  await consulatesAdminApi.updateConsulate(consulate.id, { ...toDetails(form), mark_verified: markVerified });
  return consulate.country_name;
}

function BackLink() {
  return (
    <Link className="admin-back" to="/admin/consulates">
      <span aria-hidden="true">‹&nbsp;</span>All consulates
    </Link>
  );
}

// What the page shows when the consulate is not there or could not be loaded.
function LoadProblem({ status, retry }) {
  return (
    <div>
      <BackLink />
      {status === 'not_found' ? (
        <p>Consulate not found.</p>
      ) : (
        <div className="admin-error">
          <p role="alert">Could not load the consulate.</p>
          <button type="button" className="admin-btn admin-btn--light" onClick={retry}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

function ConsulateFields({ isNew, form, setField, errors }) {
  return (
    <>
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
        <AdminTextField
          idPrefix="consulate"
          key={field.name}
          field={field}
          value={form[field.name]}
          error={errors[field.name]}
          onChange={setField}
        />
      ))}
    </>
  );
}

// The form, with who saved it last and the Shown to students switch when editing.
function ConsulateEditor({ isNew, consulate, form, errors, formError, busy, setField, save, toggleActive }) {
  return (
  <div>
    <BackLink />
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
      <ConsulateFields isNew={isNew} form={form} setField={setField} errors={errors} />
      {formError && <p role="alert">{formError}</p>}
      <SaveActions busy={busy} isNew={isNew} onVerify={() => save(true)} cancelTo="/admin/consulates" />
    </form>

    {!isNew && <ShownToStudents consulate={consulate} busy={busy} onToggle={toggleActive} />}
  </div>
  );
}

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
      const saved = await saveConsulate(form, isNew ? null : consulate, markVerified);
      navigate('/admin/consulates', { state: { saved } });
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

  if (status === 'loading') return <Loader label="Loading the consulate…" />;
  if (status === 'not_found' || status === 'error') return <LoadProblem status={status} retry={retry} />;

  return (
    <ConsulateEditor
      isNew={isNew}
      consulate={consulate}
      form={form}
      errors={errors}
      formError={formError}
      busy={busy}
      setField={setField}
      save={save}
      toggleActive={toggleActive}
    />
  );
}
