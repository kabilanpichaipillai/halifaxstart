import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  emergencyAdminApi,
  isDialable,
  MAX_NAME_LENGTH,
  MAX_SORT_ORDER,
  schoolsAdminApi,
  SECTIONS,
} from '../admin-api';
import { loadInto, useAdminForm, useInstantAction } from '../admin/useAdminForm';

// A10, #118/#162: add or edit one number on the student Emergency page. A number is turned off,
// never deleted.
const EMPTY = { section: '', name: '', phone: '', school_id: '', sort_order: '0' };

function toForm(contact) {
  return {
    section: contact.section,
    name: contact.name,
    phone: contact.phone,
    school_id: contact.school_id === null ? '' : String(contact.school_id),
    sort_order: String(contact.sort_order),
  };
}

function nameProblem(name) {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a name.';
  return trimmed.length > MAX_NAME_LENGTH ? `Use at most ${MAX_NAME_LENGTH} characters.` : null;
}

// A whole number from 0 to MAX_SORT_ORDER; blank is not 0.
function isSortOrder(text) {
  const order = Number(text);
  return text !== '' && Number.isInteger(order) && order >= 0 && order <= MAX_SORT_ORDER;
}

function check(form) {
  const errors = {};
  if (!form.section) errors.section = 'Choose a section.';
  const name = nameProblem(form.name);
  if (name) errors.name = name;
  if (!isDialable(form.phone)) {
    errors.phone = 'Enter a phone number with at least 3 digits. Use only digits, spaces and + ( ) - .';
  }
  if (!isSortOrder(form.sort_order.trim())) errors.sort_order = `Enter a whole number from 0 to ${MAX_SORT_ORDER}.`;
  return errors;
}

function toPayload(form) {
  return {
    section: form.section,
    name: form.name.trim(),
    phone: form.phone.trim(),
    school_id: form.school_id === '' ? null : Number(form.school_id),
    sort_order: Number(form.sort_order),
  };
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function useContactData(id, isNew, adminForm) {
  const { setForm, setFormError, setLoading, setNotFound } = adminForm;
  const [contact, setContact] = useState(null);
  const [schools, setSchools] = useState([]);

  useEffect(
    () =>
      loadInto(Promise.all([schoolsAdminApi.listSchools(), emergencyAdminApi.listContacts()]), {
        apply: ([loadedSchools, loadedContacts]) => {
          setSchools(loadedSchools);
          if (isNew) return;
          const found = loadedContacts.find((c) => String(c.id) === id);
          if (!found) {
            setNotFound(true);
          } else {
            setContact(found);
            setForm(toForm(found));
          }
        },
        fail: () => setFormError('Could not load the number.'),
        done: () => setLoading(false),
      }),
    [isNew, id, setFormError, setLoading, setForm, setNotFound],
  );

  return { contact, setContact, schools };
}

function ContactFields({ form, setField, errors, schoolChoices }) {
  return (
    <>
      <label>
        Section
        <select value={form.section} onChange={(e) => setField('section', e.target.value)}>
          <option value="">Choose a section</option>
          {SECTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        {errors.section && <span role="alert">{errors.section}</span>}
      </label>

      <label>
        Name
        <input value={form.name} onChange={(e) => setField('name', e.target.value)} />
        {errors.name && <span role="alert">{errors.name}</span>}
      </label>

      <label>
        Phone number
        <input type="tel" value={form.phone} onChange={(e) => setField('phone', e.target.value)} />
        {errors.phone && <span role="alert">{errors.phone}</span>}
      </label>

      <label>
        Shows to
        <select value={form.school_id} onChange={(e) => setField('school_id', e.target.value)}>
          <option value="">Every student</option>
          {schoolChoices.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <span className="admin-hint">
        Choose a school to show this as that campus number. Leave it on Every student for 911, 811 and other
        Halifax-wide numbers.
      </span>

      <label>
        Order on the page
        <input
          type="number"
          min="0"
          value={form.sort_order}
          onChange={(e) => setField('sort_order', e.target.value)}
        />
        {errors.sort_order && <span role="alert">{errors.sort_order}</span>}
      </label>
      <span className="admin-hint">Lower numbers come first inside a section.</span>
    </>
  );
}

function ContactActions({ isNew, saving, formError, onVerify }) {
  return (
    <>
      {isNew && <p className="admin-hint">A new number is saved as verified today.</p>}
      {formError && <p role="alert">{formError}</p>}

      <div className="admin-form__actions">
        <button type="submit" className="admin-btn" disabled={saving}>
          {saving ? 'Saving…' : isNew ? 'Add number' : 'Save'}
        </button>
        {!isNew && (
          <button type="button" className="admin-btn admin-btn--light" disabled={saving} onClick={onVerify}>
            Save &amp; Mark Verified
          </button>
        )}
        <Link to="/admin/emergency" className="admin-btn admin-btn--light">
          Cancel
        </Link>
      </div>
    </>
  );
}

function LastChanged({ contact }) {
  if (!contact.updated_at) return null;
  return (
    <p className="admin-hint">
      Last changed on {formatDate(contact.updated_at)}
      {contact.updated_by_email ? ` by ${contact.updated_by_email}` : ''}.
    </p>
  );
}

// Turning a number on or off saves straight away; the form is untouched.
function ContactStatusPanel({ contact, status, onToggle }) {
  return (
    <section className="admin-form admin-panel" aria-label="Status">
      <h2 className="admin-panel__title">Status</h2>
      <p>
        {contact.is_active
          ? 'This number is active: students can see it.'
          : 'This number is turned off: students can not see it.'}
      </p>
      <p>
        {contact.last_verified_at
          ? `Last verified on ${formatDate(contact.last_verified_at)}.`
          : 'Not verified yet. Check the number, then use Save & Mark Verified.'}
      </p>
      <LastChanged contact={contact} />
      <div className="admin-form__actions">
        <button type="button" className="admin-btn admin-btn--light" disabled={status.busy} onClick={onToggle}>
          {contact.is_active ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {status.error && <p role="alert">{status.error}</p>}
    </section>
  );
}

function BackLink() {
  return (
    <Link className="admin-back" to="/admin/emergency">
      ‹ All numbers
    </Link>
  );
}

export default function AdminEmergencyFormPage() {
  const { id } = useParams(); // undefined on /admin/emergency/new
  const isNew = id === undefined;
  const navigate = useNavigate();
  const adminForm = useAdminForm(EMPTY);
  const { form, setField, loading, notFound, errors, setErrors, formError, setFormError, saving, setSaving } =
    adminForm;
  const { contact, setContact, schools } = useContactData(id, isNew, adminForm);
  const status = useInstantAction(setContact, 'Could not change the number.');

  async function save(markVerified) {
    const found = check(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const payload = toPayload(form);
      if (isNew) {
        await emergencyAdminApi.createContact(payload);
      } else {
        await emergencyAdminApi.updateContact(contact.id, { ...payload, mark_verified: markVerified });
      }
      navigate('/admin/emergency');
    } catch (err) {
      setFormError(err.message || 'Could not save the number.');
      setSaving(false);
    }
  }

  if (loading) return <Loader label="Loading the number…" />;
  if (notFound) {
    return (
      <div>
        <BackLink />
        <p>Number not found.</p>
      </div>
    );
  }

  // A school that was switched off still shows on a number that already uses it.
  const schoolChoices = schools.filter((s) => s.is_active || String(s.id) === form.school_id);

  return (
    <div>
      <BackLink />
      <h1>{isNew ? 'Add number' : contact.name}</h1>

      <form
        className="admin-form admin-panel"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        noValidate
      >
        <h2 className="admin-panel__title">Number</h2>
        <ContactFields form={form} setField={setField} errors={errors} schoolChoices={schoolChoices} />
        <ContactActions isNew={isNew} saving={saving} formError={formError} onVerify={() => save(true)} />
      </form>

      {!isNew && (
        <ContactStatusPanel
          contact={contact}
          status={status}
          onToggle={() => status.run(() => emergencyAdminApi.setContactActive(contact.id, !contact.is_active))}
        />
      )}
    </div>
  );
}
