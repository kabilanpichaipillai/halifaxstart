import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { MailIcon } from './AdminIcons';
import { ORG_TYPES, organisationsAdminApi, schoolsAdminApi } from '../admin-api';
import { loadInto, useAdminForm } from '../admin/useAdminForm';
import { LabelledInput, SaveCancel } from '../admin/FormParts';

// #50: add/edit organisation form and "Invite a member" (wireframe #50, "Edit organisation").
const EMPTY = { name: '', school_id: '', type: '', is_verified: false };

function check(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'Enter a name.';
  if (!form.school_id) errors.school_id = 'Choose a school.';
  if (!form.type) errors.type = 'Choose a type.';
  return errors;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function toForm(org) {
  return { name: org.name, school_id: String(org.school_id), type: org.type, is_verified: org.is_verified };
}

function useOrganisationData(id, isNew, adminForm) {
  const { setForm, setFormError, setLoading, setNotFound } = adminForm;
  const [org, setOrg] = useState(null);
  const [schools, setSchools] = useState([]);

  useEffect(
    () =>
      loadInto(
        Promise.all([
          schoolsAdminApi.listSchools(),
          isNew ? Promise.resolve([]) : organisationsAdminApi.listOrganisations(),
        ]),
        {
          apply: ([allSchools, allOrgs]) => {
            setSchools(allSchools);
            if (isNew) return;
            const found = allOrgs.find((o) => String(o.id) === id);
            if (!found) {
              setNotFound(true);
            } else {
              setOrg(found);
              setForm(toForm(found));
            }
          },
          fail: () => setFormError('Could not load the organisation.'),
          done: () => setLoading(false),
        },
      ),
    [isNew, id, setFormError, setLoading, setForm, setNotFound],
  );

  return { org, schools };
}

function OrganisationFields({ form, setField, errors, schoolChoices }) {
  return (
    <>
      <div className="admin-form__row">
        <label>
          School
          <select value={form.school_id} onChange={(e) => setField('school_id', e.target.value)}>
            <option value="">Choose a school</option>
            {schoolChoices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {errors.school_id && <span role="alert">{errors.school_id}</span>}
        </label>
        <label>
          Type
          <select value={form.type} onChange={(e) => setField('type', e.target.value)}>
            <option value="">Choose a type</option>
            {ORG_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          {errors.type && <span role="alert">{errors.type}</span>}
        </label>
      </div>

      <label className="admin-form__check">
        <input
          type="checkbox"
          checked={form.is_verified}
          onChange={(e) => setField('is_verified', e.target.checked)}
        />
        Verified (only admins can change this)
      </label>
    </>
  );
}

// "Invite a member": a sign-up link tied to the organisation.
function InviteForm({ orgId }) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [invite, setInvite] = useState(null);
  const [inviting, setInviting] = useState(false);

  async function handleInvite(e) {
    e.preventDefault();
    setInviteError('');
    setInvite(null);
    if (!inviteEmail.trim()) {
      setInviteError('Enter an email address.');
      return;
    }
    setInviting(true);
    try {
      setInvite(await organisationsAdminApi.createInvite(orgId, inviteEmail));
      setInviteEmail('');
    } catch (err) {
      setInviteError(err.message || 'Could not create the invite.');
    } finally {
      setInviting(false);
    }
  }

  return (
    <form className="admin-form admin-panel" onSubmit={handleInvite} noValidate>
      <h2 className="admin-panel__title">
        <MailIcon />
        Invite a member
      </h2>
      <p>Creates a sign-up link tied to this organisation. It stops working after 7 days.</p>
      <label>
        Email
        <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
        {inviteError && <span role="alert">{inviteError}</span>}
      </label>
      <div className="admin-form__actions">
        <button type="submit" className="admin-btn" disabled={inviting}>
          {inviting ? 'Creating…' : 'Create invite link'}
        </button>
      </div>
      {invite && (
        <p className="admin-note" role="status">
          Invite for {invite.email} (valid until {formatDate(invite.expires_at)}):{' '}
          <code>{invite.invite_url}</code>
        </p>
      )}
    </form>
  );
}

function BackLink() {
  return (
    <Link className="admin-back" to="/admin/organisations">
      ‹ All organisations
    </Link>
  );
}

export default function AdminOrganisationFormPage() {
  const { id } = useParams(); // undefined on /admin/organisations/new
  const isNew = id === undefined;
  const navigate = useNavigate();
  const adminForm = useAdminForm(EMPTY);
  const { form, setField, loading, notFound, errors, setErrors, formError, setFormError, saving, setSaving } =
    adminForm;
  const { org, schools } = useOrganisationData(id, isNew, adminForm);

  async function handleSubmit(e) {
    e.preventDefault();
    const found = check(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    const payload = {
      name: form.name.trim(),
      school_id: Number(form.school_id),
      type: form.type,
      is_verified: form.is_verified,
    };
    setSaving(true);
    try {
      if (isNew) {
        await organisationsAdminApi.createOrganisation(payload);
      } else {
        await organisationsAdminApi.updateOrganisation(org.id, payload);
      }
      navigate('/admin/organisations');
    } catch (err) {
      setFormError(err.message || 'Could not save the organisation.');
      setSaving(false);
    }
  }

  if (loading) return <Loader label="Loading the organisation…" />;
  if (notFound) {
    return (
      <div>
        <BackLink />
        <p>Organisation not found.</p>
      </div>
    );
  }

  // A school that was switched off still shows on an organisation that already uses it.
  const schoolChoices = schools.filter((s) => s.is_active || String(s.id) === form.school_id);

  return (
    <div>
      <BackLink />
      <h1>{isNew ? 'Add organisation' : org.name}</h1>

      <form className="admin-form admin-panel" onSubmit={handleSubmit} noValidate>
        <LabelledInput
          label="Name"
          value={form.name}
          error={errors.name}
          onChange={(value) => setField('name', value)}
        />
        <OrganisationFields form={form} setField={setField} errors={errors} schoolChoices={schoolChoices} />
        <SaveCancel saving={saving} error={formError} cancelTo="/admin/organisations" />
      </form>

      {!isNew && <InviteForm orgId={org.id} />}
    </div>
  );
}
