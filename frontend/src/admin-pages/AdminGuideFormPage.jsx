import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { PlusIcon } from './AdminIcons';
import { ApiError } from '../api';
import { guidesAdminApi, tasksAdminApi } from '../admin-api';
import {
  emptyGuideForm,
  MAX_STEPS,
  toGuideForm,
  toGuidePayload,
  validateGuide,
} from '../validation/guide';
import { NOT_FOUND } from '../api/statusCodes';
import { Field } from './AdminGuideFields';
import { StepEditor, useGuideSteps } from './AdminGuideStepEditor';

// #110/#23b (A9): create or edit a guided application as content. Admins choose each step's type
// and wording, where each answer leads (AC3) and the order (AC4); the student guide player reads
// the saved guide as it is (AC5). Each step's editor is in AdminGuideStepEditor.jsx (#179).

const NETWORK_ERROR = "We couldn't save that. Please try again.";
const GUIDE_TEXT = [
  { name: 'title', label: 'Guide title', hint: 'Shown at the top of every step, e.g. "SIN guide"' },
  {
    name: 'back_label',
    label: 'Back link wording',
    hint: 'The link back to the task when a guide pauses',
  },
  {
    name: 'finished_message',
    label: 'Message when finished',
    hint: 'The green banner after Finish guide',
  },
  { name: 'finished_title', label: 'Finished screen heading' },
];

function saveErrorMessage(error) {
  if (!(error instanceof ApiError)) return NETWORK_ERROR;
  return error.message === 'Request failed' ? NETWORK_ERROR : error.message;
}

function GuideDetails({ form, errors, tasks, isNew, onChange }) {
  return (
    <section className="admin-panel admin-guide-details" aria-labelledby="guide-details">
      <h2 id="guide-details" className="admin-panel__title">
        Guide
      </h2>
      {isNew && (
        <div className="admin-field">
          <label htmlFor="guide-task">Task</label>
          <select
            id="guide-task"
            value={form.task_id}
            aria-invalid={errors.task_id ? true : undefined}
            onChange={(e) => onChange('task_id', e.target.value)}
          >
            <option value="">Choose a task</option>
            {tasks.map((task) => (
              <option key={task.id} value={String(task.id)}>
                {task.title}
              </option>
            ))}
          </select>
          <span className="admin-hint">
            Only tasks without a guide are listed: a task has one guide.
          </span>
          {errors.task_id && <span role="alert">{errors.task_id}</span>}
        </div>
      )}
      {GUIDE_TEXT.map(({ name, label, hint }) => (
        <Field
          key={name}
          id={`guide-${name}`}
          label={label}
          hint={hint}
          value={form[name]}
          error={errors[name]}
          onChange={(value) => onChange(name, value)}
        />
      ))}
      <Field
        id="guide-finished-body"
        label="Finished screen text"
        hint="Optional. One paragraph per line."
        kind="textarea"
        value={form.finished_body}
        onChange={(value) => onChange('finished_body', value)}
      />
    </section>
  );
}

function GuideForm({ guide, tasks }) {
  const isNew = guide === null;
  const navigate = useNavigate();
  const [form, setForm] = useState(() => (guide ? toGuideForm(guide) : emptyGuideForm()));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const steps = useGuideSteps(setForm);

  async function save() {
    const found = validateGuide(form, { isNew });
    setErrors(found);
    setFormError(Object.keys(found).length ? 'Fix the fields marked below, then save again.' : '');
    if (Object.keys(found).length) return;
    setBusy(true);
    const body = toGuidePayload(form);
    try {
      if (isNew) await guidesAdminApi.createGuide({ task_id: Number(form.task_id), ...body });
      else await guidesAdminApi.updateGuide(guide.id, body);
      navigate('/admin/guides', { state: { saved: body.title } });
    } catch (error) {
      setFormError(saveErrorMessage(error));
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>{isNew ? 'New guide' : guide.title}</h1>
      {!isNew && <p className="admin-meta">For the task “{guide.task.title}”</p>}
      <form
        className="admin-form admin-guide-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <GuideDetails
          form={form}
          errors={errors}
          tasks={tasks}
          isNew={isNew}
          onChange={(name, value) => setForm((f) => ({ ...f, [name]: value }))}
        />
        <h2>Steps</h2>
        <p className="admin-hint">Students see one step at a time, in this order.</p>
        {form.steps.map((step, index) => (
          <StepEditor
            key={step.id}
            step={step}
            index={index}
            steps={form.steps}
            errors={errors}
            onStepChange={(patch) => steps.change(index, patch)}
            onMove={(offset) => steps.move(index, offset)}
            onRemove={() => steps.remove(index)}
          />
        ))}
        <button
          type="button"
          className="admin-btn admin-btn--light"
          disabled={form.steps.length >= MAX_STEPS}
          onClick={steps.add}
        >
          <PlusIcon />
          Add step
        </button>
        {errors.steps && <p role="alert">{errors.steps}</p>}
        {formError && <p role="alert">{formError}</p>}
        <div className="admin-form__actions">
          <button type="submit" className="admin-btn" disabled={busy}>
            Save guide
          </button>
          <Link to="/admin/guides" className="admin-btn admin-btn--light">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

// A new guide can be for any task that has none yet; editing loads the one guide.
async function loadEditor(id) {
  if (id) return { guide: await guidesAdminApi.getGuide(id), tasks: [] };
  const [guides, tasks] = await Promise.all([
    guidesAdminApi.listGuides(),
    tasksAdminApi.listTasks(),
  ]);
  const taken = new Set(guides.map((g) => g.task.id));
  const free = tasks
    .filter((t) => !taken.has(t.id))
    .sort((a, b) => a.title.localeCompare(b.title, 'en'));
  return { guide: null, tasks: free };
}

function useGuideEditor(id) {
  const [state, setState] = useState({ status: 'loading', guide: null, tasks: [] });
  const load = useCallback(() => {
    let cancelled = false;
    setState({ status: 'loading', guide: null, tasks: [] });
    loadEditor(id)
      .then((data) => !cancelled && setState({ status: 'ready', ...data }))
      .catch((error) => {
        if (cancelled) return;
        const missing = error instanceof ApiError && error.status === NOT_FOUND;
        setState({ status: missing ? 'not_found' : 'error', guide: null, tasks: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);
  useEffect(load, [load]);
  return { ...state, retry: load };
}

/** #110/#23b (A9): /admin/guides/new creates a guide; /admin/guides/<id> edits one. */
export default function AdminGuideFormPage() {
  const { id } = useParams();
  const { status, guide, tasks, retry } = useGuideEditor(id);
  const back = (
    <Link className="admin-back" to="/admin/guides">
      <span aria-hidden="true">‹&nbsp;</span>All guides
    </Link>
  );

  if (status === 'loading') return <Loader label="Loading the guide…" />;
  if (status === 'not_found') {
    return (
      <div>
        {back}
        <p>Guide not found.</p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div>
        {back}
        <div className="admin-error">
          <p role="alert">Could not load the guide.</p>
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
      <GuideForm guide={guide} tasks={tasks} />
    </div>
  );
}
