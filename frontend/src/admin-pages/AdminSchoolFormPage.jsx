import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { schoolsAdminApi } from '../admin-api/index.js';
import { useAdminForm } from '../admin/useAdminForm';
import { LabelledInput } from '../admin/FormParts';

// #113: add/edit school form (wireframe #50, "Edit school").
const EMPTY = {
  name: '',
  short_name: '',
  city: '',
  website: '',
  includes_transit_pass: false,
  is_active: true,
};

function check(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'Enter a name.';
  if (!form.short_name.trim()) errors.short_name = 'Enter a short name.';
  if (!form.city.trim()) errors.city = 'Enter a city.';
  const site = form.website.trim();
  if (site && !site.startsWith('https://')) {
    errors.website = 'Website must start with https://';
  }
  return errors;
}

export default function AdminSchoolFormPage() {
  const { shortName } = useParams(); // undefined on /admin/schools/new
  const isNew = shortName === undefined;
  const navigate = useNavigate();

  const [school, setSchool] = useState(null);
  const {
    form,
    setForm,
    setField,
    loading,
    setLoading,
    notFound,
    setNotFound,
    errors,
    setErrors,
    formError,
    setFormError,
    saving,
    setSaving,
  } = useAdminForm(EMPTY, !isNew);

  useEffect(() => {
    if (isNew) return undefined;
    let cancelled = false;
    schoolsAdminApi.listSchools().then((all) => {
      if (cancelled) return;
      const found = all.find(
        (s) => s.short_name.toLowerCase() === shortName.toLowerCase(),
      );
      if (!found) {
        setNotFound(true);
      } else {
        setSchool(found);
        setForm({
          ...EMPTY,
          ...found,
          city: found.city ?? '',
          website: found.website ?? '',
        });
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isNew, shortName, setForm, setLoading, setNotFound]);

  async function handleSubmit(e) {
    e.preventDefault();
    const found = check(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    const payload = {
      name: form.name.trim(),
      short_name: form.short_name.trim(),
      city: form.city.trim(),
      website: form.website.trim() || null,
      includes_transit_pass: form.includes_transit_pass,
      is_active: form.is_active,
    };
    setSaving(true);
    try {
      if (isNew) {
        await schoolsAdminApi.createSchool(payload);
      } else {
        await schoolsAdminApi.updateSchool(school.id, payload);
      }
      navigate('/admin/schools');
    } catch (err) {
      setFormError(err.message || 'Could not save the school.');
      setSaving(false);
    }
  }

  if (loading) return <Loader label="Loading the school…" />;
  if (notFound) {
    return (
      <div>
        <Link to="/admin/schools">‹ All schools</Link>
        <p>School not found.</p>
      </div>
    );
  }

  return (
    <div>
      <Link to="/admin/schools">‹ All schools</Link>
      <h1>{isNew ? 'Add school' : school.name}</h1>

      <form className="admin-form" onSubmit={handleSubmit} noValidate>
        <LabelledInput
          label="Name"
          value={form.name}
          error={errors.name}
          onChange={(value) => setField('name', value)}
        />

        <div className="admin-form__row">
          <LabelledInput
            label="Short name"
            value={form.short_name}
            error={errors.short_name}
            onChange={(value) => setField('short_name', value)}
          />
          <LabelledInput
            label="City"
            value={form.city}
            error={errors.city}
            onChange={(value) => setField('city', value)}
          />
        </div>

        <LabelledInput
          label="Website"
          value={form.website}
          error={errors.website}
          onChange={(value) => setField('website', value)}
        />

        <label className="admin-form__check">
          <input
            type="checkbox"
            checked={form.includes_transit_pass}
            onChange={(e) =>
              setField('includes_transit_pass', e.target.checked)
            }
          />
          Includes a transit pass
        </label>

        <label className="admin-form__check">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setField('is_active', e.target.checked)}
          />
          Active
        </label>

        {formError && <p role="alert">{formError}</p>}

        <div className="admin-form__actions">
          <button type="submit" className="admin-btn" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Link to="/admin/schools" className="admin-btn admin-btn--light">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}