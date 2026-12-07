import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import {
  BasicsSection,
  DeadlineSection,
  DocumentsSection,
  TaskStatusPanel,
  WhoSeesItSection,
} from './AdminTaskFormSections';
import { SaveCancel } from '../admin/FormParts';
import {
  CATEGORIES,
  categoryLabel,
  MAX_DOCUMENTS,
  MAX_LINKS,
  placesAdminApi,
  schoolsAdminApi,
  tasksAdminApi,
} from '../admin-api';
import { loadInto, useAdminForm, useInstantAction } from '../admin/useAdminForm';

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

// #180: one small check per rule (the single check() had a complexity of 21). Each returns the
// field's message, or undefined when it is fine.
const REQUIRED = [
  ['title', 'Enter a title.'],
  ['short_description', 'Enter a short description.'],
  ['category', 'Choose a category.'],
  ['priority_group', 'Choose a group.'],
];

function minutesError({ estimated_time_minutes: minutes }) {
  const whole = Number.isInteger(Number(minutes)) && Number(minutes) >= 1;
  return minutes !== '' && !whole ? 'Enter a whole number of minutes, or leave it empty.' : undefined;
}

function deadlineError(form) {
  const days = form.deadline_days_offset;
  if (form.deadline_type === 'arrival_relative' && (days === '' || !Number.isInteger(Number(days)))) {
    return 'Enter the number of days from arrival.';
  }
  return form.deadline_type === 'fixed_date' && !form.fixed_deadline_date ? 'Choose the deadline date.' : undefined;
}

function documentsError(form) {
  return documentList(form).length > MAX_DOCUMENTS ? `List at most ${MAX_DOCUMENTS} documents.` : undefined;
}

function linksError(form) {
  const links = usedLinks(form);
  if (links.length > MAX_LINKS) return `Add at most ${MAX_LINKS} links.`;
  const broken = links.some((l) => !l.label || !URL_PATTERN.test(l.url));
  return broken ? 'Each link needs a label and an address starting with http:// or https://.' : undefined;
}

function sourceError(form) {
  const url = form.source_url.trim();
  return url && !URL_PATTERN.test(url) ? 'Enter an address starting with http:// or https://.' : undefined;
}

function slugError(form, isNew) {
  const slug = form.slug.trim();
  return isNew && slug && !SLUG_PATTERN.test(slug)
    ? 'Use lowercase letters, numbers, hyphens and underscores.'
    : undefined;
}

function check(form, isNew) {
  const errors = {};
  for (const [name, message] of REQUIRED) {
    if (!String(form[name]).trim()) errors[name] = message;
  }
  const found = {
    estimated_time_minutes: minutesError(form),
    deadline: deadlineError(form),
    documents: documentsError(form),
    links: linksError(form),
    source_url: sourceError(form),
    slug: slugError(form, isNew),
  };
  for (const [name, message] of Object.entries(found)) {
    if (message) errors[name] = message;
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

// The schools, tasks and the task being edited (one call), and the places (their own call, so a
// failure there never blocks the rest of the form).
function useTaskFormData(id, isNew, adminForm) {
  const { setForm, setFormError, setLoading, setNotFound } = adminForm;
  const [task, setTask] = useState(null);
  const [allTasks, setAllTasks] = useState([]);
  const [schools, setSchools] = useState([]);
  const [places, setPlaces] = useState([]);

  useEffect(
    () =>
      loadInto(Promise.all([schoolsAdminApi.listSchools(), tasksAdminApi.listTasks()]), {
        apply: ([loadedSchools, loadedTasks]) => {
          setSchools(loadedSchools);
          setAllTasks(loadedTasks);
          if (isNew) return;
          const found = loadedTasks.find((t) => String(t.id) === id);
          if (!found) {
            setNotFound(true);
          } else {
            setTask(found);
            setForm(toForm(found));
          }
        },
        fail: () => setFormError('Could not load the task.'),
        done: () => setLoading(false),
      }),
    [isNew, id, setFormError, setLoading, setForm, setNotFound],
  );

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

  return { task, setTask, allTasks, schools, places };
}

// What the drop-downs and checkboxes offer. Something switched off still shows on a task that uses it.
function choicesFor(form, { task, allTasks, schools, places }) {
  const knownCategory = !form.category || CATEGORIES.some((c) => c.value === form.category);
  return {
    categoryChoices: knownCategory
      ? CATEGORIES
      : [...CATEGORIES, { value: form.category, label: categoryLabel(form.category) }],
    schoolChoices: schools.filter((s) => s.is_active || form.school_ids.includes(s.id)),
    placeChoices: places.filter((p) => p.is_active || p.id === task?.place_id),
    otherTasks: allTasks.filter((t) => t.id !== task?.id),
  };
}

function BackLink() {
  return (
    <Link className="admin-back" to="/admin/tasks">
      ‹ All tasks
    </Link>
  );
}

// Nothing to edit: the task doesn't exist, or an existing task failed to load.
const cannotShow = (notFound, isNew, task) => notFound || (!isNew && !task);

function TaskLoadProblem({ notFound, formError }) {
  return (
    <div>
      <BackLink />
      {notFound ? <p>Task not found.</p> : <p role="alert">{formError || 'Could not load the task.'}</p>}
    </div>
  );
}

export default function AdminTaskFormPage() {
  const { id } = useParams(); // undefined on /admin/tasks/new
  const isNew = id === undefined;
  const navigate = useNavigate();
  const adminForm = useAdminForm(EMPTY);
  const { form, setForm, setField, loading, notFound, errors, setErrors, formError, setFormError, saving, setSaving } =
    adminForm;
  const data = useTaskFormData(id, isNew, adminForm);
  const { task, setTask } = data;
  const status = useInstantAction(setTask, 'Could not change the task.');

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

  if (loading) return <Loader label="Loading the task…" />;
  if (cannotShow(notFound, isNew, task)) return <TaskLoadProblem notFound={notFound} formError={formError} />;

  const fields = { form, setField, errors, isNew, task, ...choicesFor(form, data) };
  return (
    <div>
      <BackLink />
      <h1>{isNew ? 'Add task' : task.title}</h1>

      <form className="admin-form admin-panel" onSubmit={handleSubmit} noValidate>
        <BasicsSection {...fields} />
        <WhoSeesItSection {...fields} />
        <DeadlineSection {...fields} />
        <DocumentsSection {...fields} setLink={setLink} />
        <SaveCancel saving={saving} error={formError} cancelTo="/admin/tasks" />
      </form>

      {!isNew && (
        <TaskStatusPanel
          task={task}
          status={status}
          formatDate={formatDate}
          onToggle={() => status.run(() => tasksAdminApi.setTaskActive(task.id, !task.is_active))}
          onVerify={() => status.run(() => tasksAdminApi.verifyTask(task.id))}
        />
      )}
    </div>
  );
}
