import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { PlusIcon } from '../components/AdminIcons';
import { placesAdminApi, schoolsAdminApi, tasksAdminApi } from '../api';
import {
  CATEGORIES,
  DEADLINE_TYPES,
  MAX_DOCUMENTS,
  MAX_LINKS,
  PRIORITY_GROUPS,
  categoryLabel,
} from '../api/httpTasksAdminApi';

// #58/#121: add/edit a library task. A task is turned off, never deleted.
const EMPTY = {
  slug: '',
  title: '',
  short_description: '',
  full_description: '',
  category: '',
  priority_group: '',
  estimated_time_minutes: '',
  is_international_only: false,
  is_application: false,
  place_id: null,
  deadline_type: 'none',
  deadline_days_offset: '',
  fixed_deadline_date: '',
  documents: '',
  links: [],
  source_url: '',
  school_ids: [],
  prerequisite_ids: [],
};

const URL_PATTERN = /^https?:\/\/\S+$/;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function toForm(task) {
  return {
    ...EMPTY,
    slug: task.slug,
    title: task.title,
    short_description: task.short_description,
    full_description: task.full_description ?? '',
    category: task.category,
    priority_group: task.priority_group,
    estimated_time_minutes: task.estimated_time_minutes ?? '',
    is_international_only: task.is_international_only,
    is_application: task.is_application,
    place_id: task.place_id,
    deadline_type: task.deadline_type,
    deadline_days_offset: task.deadline_days_offset ?? '',
    fixed_deadline_date: task.fixed_deadline_date ?? '',
    documents: task.required_documents.join('\n'),
    links: task.official_links.map((l) => ({ ...l })),
    source_url: task.source_url ?? '',
    school_ids: task.school_ids,
    prerequisite_ids: task.prerequisite_ids,
  };
}

function documentList(form) {
  return form.documents
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

// A link row with nothing in it is ignored; a half-filled one is an error.
function usedLinks(form) {
  return form.links
    .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
    .filter((l) => l.label || l.url);
}

function check(form, isNew) {
  const errors = {};
  if (!form.title.trim()) errors.title = 'Enter a title.';
  if (!form.short_description.trim()) errors.short_description = 'Enter a short description.';
  if (!form.category) errors.category = 'Choose a category.';
  if (!form.priority_group) errors.priority_group = 'Choose a group.';
  const minutes = form.estimated_time_minutes;
  if (minutes !== '' && !(Number.isInteger(Number(minutes)) && Number(minutes) >= 1)) {
    errors.estimated_time_minutes = 'Enter a whole number of minutes, or leave it empty.';
  }
  const days = form.deadline_days_offset;
  if (form.deadline_type === 'arrival_relative' && (days === '' || !Number.isInteger(Number(days)))) {
    errors.deadline = 'Enter the number of days from arrival.';
  }
  if (form.deadline_type === 'fixed_date' && !form.fixed_deadline_date) {
    errors.deadline = 'Choose the deadline date.';
  }
  if (documentList(form).length > MAX_DOCUMENTS) {
    errors.documents = `List at most ${MAX_DOCUMENTS} documents.`;
  }
  const links = usedLinks(form);
  if (links.length > MAX_LINKS) {
    errors.links = `Add at most ${MAX_LINKS} links.`;
  } else if (links.some((l) => !l.label || !URL_PATTERN.test(l.url))) {
    errors.links = 'Each link needs a label and an address starting with http:// or https://.';
  }
  if (form.source_url.trim() && !URL_PATTERN.test(form.source_url.trim())) {
    errors.source_url = 'Enter an address starting with http:// or https://.';
  }
  if (isNew && form.slug.trim() && !SLUG_PATTERN.test(form.slug.trim())) {
    errors.slug = 'Use lowercase letters, numbers, hyphens and underscores.';
  }
  return errors;
}

function toPayload(form) {
  const arrival = form.deadline_type === 'arrival_relative';
  return {
    title: form.title.trim(),
    short_description: form.short_description.trim(),
    full_description: form.full_description.trim() || null,
    category: form.category,
    priority_group: form.priority_group,
    estimated_time_minutes: form.estimated_time_minutes === '' ? null : Number(form.estimated_time_minutes),
    is_international_only: form.is_international_only,
    is_application: form.is_application,
    place_id: form.place_id,
    deadline_type: form.deadline_type,
    deadline_days_offset: arrival ? Number(form.deadline_days_offset) : null,
    fixed_deadline_date: form.deadline_type === 'fixed_date' ? form.fixed_deadline_date : null,
    required_documents: documentList(form),
    official_links: usedLinks(form),
    source_url: form.source_url.trim() || null,
    school_ids: form.school_ids,
    prerequisite_ids: form.prerequisite_ids,
  };
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function toggle(list, value) {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export default function AdminTaskFormPage() {
  const { id } = useParams(); // undefined on /admin/tasks/new
  const isNew = id === undefined;
  const navigate = useNavigate();

  const [task, setTask] = useState(null);
  const [allTasks, setAllTasks] = useState([]);
  const [schools, setSchools] = useState([]);
  const [places, setPlaces] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([schoolsAdminApi.listSchools(), tasksAdminApi.listTasks()])
      .then(([loadedSchools, loadedTasks]) => {
        if (cancelled) return;
        setSchools(loadedSchools);
        setAllTasks(loadedTasks);
        if (!isNew) {
          const found = loadedTasks.find((t) => String(t.id) === id);
          if (!found) {
            setNotFound(true);
          } else {
            setTask(found);
            setForm(toForm(found));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setFormError('Could not load the task.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, id]);

  // Places load on their own, so a failure here never blocks the rest of the form.
  useEffect(() => {
    let cancelled = false;
    placesAdminApi
      .listPlaces()
      .then((loaded) => {
        if (!cancelled) setPlaces(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  function setLink(index, name, value) {
    setForm((f) => ({
      ...f,
      links: f.links.map((l, i) => (i === index ? { ...l, [name]: value } : l)),
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const found = check(form, isNew);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const payload = toPayload(form);
      if (isNew) {
        await tasksAdminApi.createTask(form.slug.trim() ? { ...payload, slug: form.slug.trim() } : payload);
      } else {
        await tasksAdminApi.updateTask(task.id, payload);
      }
      navigate('/admin/tasks');
    } catch (err) {
      setFormError(err.message || 'Could not save the task.');
      setSaving(false);
    }
  }

  // Turning a task on or off, or marking it checked, saves straight away; the form is untouched.
  async function changeStatus(action) {
    setStatusError('');
    setStatusBusy(true);
    try {
      setTask(await action());
    } catch (err) {
      setStatusError(err.message || 'Could not change the task.');
    } finally {
      setStatusBusy(false);
    }
  }

  if (loading) return <Loader label="Loading the task…" />;
  if (notFound) {
    return (
      <div>
        <Link className="admin-back" to="/admin/tasks">‹ All tasks</Link>
        <p>Task not found.</p>
      </div>
    );
  }

  if (!isNew && !task) {
    return (
      <div>
        <Link className="admin-back" to="/admin/tasks">‹ All tasks</Link>
        <p role="alert">{formError || 'Could not load the task.'}</p>
      </div>
    );
  }

  // A category that isn't in the usual list still shows on a task that already uses it.
  const categoryChoices = CATEGORIES.some((c) => c.value === form.category) || !form.category
    ? CATEGORIES
    : [...CATEGORIES, { value: form.category, label: categoryLabel(form.category) }];
  // A school that was switched off still shows on a task that already uses it.
  const schoolChoices = schools.filter((s) => s.is_active || form.school_ids.includes(s.id));
  // A place that was turned off still shows on a task that already uses it.
  const placeChoices = places.filter((p) => p.is_active || p.id === task?.place_id);
  const otherTasks = allTasks.filter((t) => t.id !== task?.id);

  return (
    <div>
      <Link className="admin-back" to="/admin/tasks">‹ All tasks</Link>
      <h1>{isNew ? 'Add task' : task.title}</h1>

      <form className="admin-form admin-panel" onSubmit={handleSubmit} noValidate>
        <h2 className="admin-panel__title">Basics</h2>

        {isNew ? (
          <>
            <label>
              Slug (optional)
              <input value={form.slug} onChange={(e) => setField('slug', e.target.value)} />
              {errors.slug && <span role="alert">{errors.slug}</span>}
            </label>
            <span className="admin-hint">
              A short code name. Made from the title if you leave it empty, and it can&apos;t be changed later.
            </span>
          </>
        ) : (
          <p className="admin-hint">
            Slug: <code>{task.slug}</code> (can&apos;t be changed)
          </p>
        )}

        <label>
          Title
          <input value={form.title} onChange={(e) => setField('title', e.target.value)} />
          {errors.title && <span role="alert">{errors.title}</span>}
        </label>

        <label>
          Short description
          <input
            value={form.short_description}
            onChange={(e) => setField('short_description', e.target.value)}
          />
          {errors.short_description && <span role="alert">{errors.short_description}</span>}
        </label>

        <label>
          Full description (Markdown)
          <textarea
            rows={6}
            value={form.full_description}
            onChange={(e) => setField('full_description', e.target.value)}
          />
        </label>

        <div className="admin-form__row">
          <label>
            Category
            <select value={form.category} onChange={(e) => setField('category', e.target.value)}>
              <option value="">Choose a category</option>
              {categoryChoices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            {errors.category && <span role="alert">{errors.category}</span>}
          </label>
          <label>
            Checklist group
            <select
              value={form.priority_group}
              onChange={(e) => setField('priority_group', e.target.value)}
            >
              <option value="">Choose a group</option>
              {PRIORITY_GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
            {errors.priority_group && <span role="alert">{errors.priority_group}</span>}
          </label>
        </div>

        <label>
          Estimated time (minutes)
          <input
            type="number"
            min="1"
            value={form.estimated_time_minutes}
            onChange={(e) => setField('estimated_time_minutes', e.target.value)}
          />
          {errors.estimated_time_minutes && <span role="alert">{errors.estimated_time_minutes}</span>}
        </label>

        <label className="admin-form__check">
          <input
            type="checkbox"
            checked={form.is_international_only}
            onChange={(e) => setField('is_international_only', e.target.checked)}
          />
          Only for international students
        </label>
        <label className="admin-form__check">
          <input
            type="checkbox"
            checked={form.is_application}
            onChange={(e) => setField('is_application', e.target.checked)}
          />
          Application task (students can mark it Applied)
        </label>

        <div className="admin-field">
          <label htmlFor="task-place">Place</label>
          <select
            id="task-place"
            value={form.place_id ?? ''}
            onChange={(e) =>
              setField('place_id', e.target.value === '' ? null : Number(e.target.value))
            }
          >
            <option value="">No place</option>
            {placeChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.is_active ? p.name : `${p.name} (turned off)`}
              </option>
            ))}
          </select>
          <span className="admin-hint">
            Where students go for this task. The address and hours come from the place.
          </span>
        </div>

        <h2 className="admin-panel__title">Who sees it</h2>
        <fieldset className="admin-checks">
          <legend>Schools</legend>
          <span className="admin-hint">Leave all unticked to show the task to every school.</span>
          {schoolChoices.map((s) => (
            <label key={s.id} className="admin-form__check">
              <input
                type="checkbox"
                checked={form.school_ids.includes(s.id)}
                onChange={() => setField('school_ids', toggle(form.school_ids, s.id))}
              />
              {s.name}
            </label>
          ))}
        </fieldset>

        <fieldset className="admin-checks admin-checks--scroll">
          <legend>Must be finished first</legend>
          <span className="admin-hint">
            Students can&apos;t finish this task until these are done. A loop is refused.
          </span>
          {otherTasks.length === 0 && <span className="admin-hint">There are no other tasks yet.</span>}
          {otherTasks.map((t) => (
            <label key={t.id} className="admin-form__check">
              <input
                type="checkbox"
                checked={form.prerequisite_ids.includes(t.id)}
                onChange={() => setField('prerequisite_ids', toggle(form.prerequisite_ids, t.id))}
              />
              {t.title}
            </label>
          ))}
        </fieldset>

        <h2 className="admin-panel__title">Deadline</h2>
        <div className="admin-form__row">
          <label>
            Deadline
            <select
              value={form.deadline_type}
              onChange={(e) => setField('deadline_type', e.target.value)}
            >
              {DEADLINE_TYPES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {form.deadline_type === 'arrival_relative' && (
            <label>
              Days from arrival
              <input
                type="number"
                value={form.deadline_days_offset}
                onChange={(e) => setField('deadline_days_offset', e.target.value)}
              />
            </label>
          )}
          {form.deadline_type === 'fixed_date' && (
            <label>
              Deadline date
              <input
                type="date"
                value={form.fixed_deadline_date}
                onChange={(e) => setField('fixed_deadline_date', e.target.value)}
              />
            </label>
          )}
        </div>
        {errors.deadline && <span role="alert">{errors.deadline}</span>}

        <h2 className="admin-panel__title">Documents and links</h2>
        <label>
          Required documents (one per line, up to {MAX_DOCUMENTS})
          <textarea
            rows={4}
            value={form.documents}
            onChange={(e) => setField('documents', e.target.value)}
          />
          {errors.documents && <span role="alert">{errors.documents}</span>}
        </label>

        <fieldset className="admin-checks">
          <legend>Official links (up to {MAX_LINKS})</legend>
          {form.links.map((link, index) => (
            <div className="admin-link-row" key={index}>
              <label>
                {`Link ${index + 1} label`}
                <input value={link.label} onChange={(e) => setLink(index, 'label', e.target.value)} />
              </label>
              <label>
                {`Link ${index + 1} address`}
                <input value={link.url} onChange={(e) => setLink(index, 'url', e.target.value)} />
              </label>
              <button
                type="button"
                className="admin-btn admin-btn--light"
                onClick={() => setField('links', form.links.filter((_, i) => i !== index))}
              >
                {`Remove link ${index + 1}`}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="admin-btn admin-btn--light"
            disabled={form.links.length >= MAX_LINKS}
            onClick={() => setField('links', [...form.links, { label: '', url: '' }])}
          >
            <PlusIcon />
            Add link
          </button>
          {errors.links && <span role="alert">{errors.links}</span>}
        </fieldset>

        <label>
          Source page (address)
          <input value={form.source_url} onChange={(e) => setField('source_url', e.target.value)} />
          {errors.source_url && <span role="alert">{errors.source_url}</span>}
        </label>

        {formError && <p role="alert">{formError}</p>}

        <div className="admin-form__actions">
          <button type="submit" className="admin-btn" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Link to="/admin/tasks" className="admin-btn admin-btn--light">
            Cancel
          </Link>
        </div>
      </form>

      {!isNew && (
        <section className="admin-form admin-panel" aria-label="Status">
          <h2 className="admin-panel__title">Status</h2>
          <p>
            {task.is_active
              ? 'This task is active: students can see it.'
              : 'This task is turned off: students can not see it.'}
          </p>
          <p>
            {task.last_verified_at
              ? `Last verified on ${formatDate(task.last_verified_at)}.`
              : 'Not verified yet. Check it against its source, then mark it verified.'}
          </p>
          <div className="admin-form__actions">
            <button
              type="button"
              className="admin-btn admin-btn--light"
              disabled={statusBusy}
              onClick={() => changeStatus(() => tasksAdminApi.setTaskActive(task.id, !task.is_active))}
            >
              {task.is_active ? 'Turn off' : 'Turn on'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--light"
              disabled={statusBusy}
              onClick={() => changeStatus(() => tasksAdminApi.verifyTask(task.id))}
            >
              Mark as verified
            </button>
          </div>
          {statusError && <p role="alert">{statusError}</p>}
        </section>
      )}
    </div>
  );
}
