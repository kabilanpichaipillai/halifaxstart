import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { PlusIcon } from './AdminIcons';
import { ApiError } from '../api';
import { guidesAdminApi, tasksAdminApi } from '../admin-api';
import {
  emptyGuideForm,
  emptyOption,
  emptyStep,
  MAX_ANSWERS,
  MAX_STEPS,
  STEP_TYPES,
  toGuideForm,
  toGuidePayload,
  validateGuide,
} from '../validation/guide';
import { NOT_FOUND } from '../api/statusCodes';

// A "leads to" choice that jumps is kept in the select as goto:<step id>.
const GOTO_PREFIX = 'goto:';

// #110/#23b (A9): create or edit a guided application as content. Admins choose each step's type
// and wording, where each answer leads (AC3) and the order (AC4); the student guide player reads
// the saved guide as it is (AC5).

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

/** One labelled input or textarea with its hint and error. */
function Field({ id, label, value, onChange, error, hint, kind = 'text' }) {
  const props = {
    id,
    value,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy(id, error, hint),
    onChange: (e) => onChange(e.target.value),
  };
  return (
    <div className="admin-field">
      <label htmlFor={id}>{label}</label>
      {kind === 'textarea' ? <textarea rows={3} {...props} /> : <input type={kind} {...props} />}
      <FieldNotes id={id} hint={hint} error={error} />
    </div>
  );
}

// The ids of the field's error and hint, for aria-describedby; undefined when it has neither.
function describedBy(id, error, hint) {
  return [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
}

// The hint, then the error, under the field.
function FieldNotes({ id, hint, error }) {
  return (
    <>
      {hint && (
        <span id={`${id}-hint`} className="admin-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </>
  );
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

function leadsValue(option) {
  return option.leads === 'goto' ? `${GOTO_PREFIX}${option.goTo}` : option.leads;
}

function leadsPatch(value) {
  if (value.startsWith(GOTO_PREFIX)) return { leads: 'goto', goTo: value.slice(GOTO_PREFIX.length) };
  return { leads: value, goTo: '' };
}

function AnswerEditor({ step, stepNumber, index, steps, canRemove, onChange, onRemove }) {
  const option = step.options[index];
  const name = `Step ${stepNumber} answer ${index + 1}`;
  const id = `step-${stepNumber}-answer-${index + 1}`;
  return (
    <div className="admin-guide-answer">
      <Field id={id} label={name} value={option.label} onChange={(label) => onChange({ label })} />
      <div className="admin-field">
        <label htmlFor={`${id}-leads`}>{`${name} leads to`}</label>
        <select
          id={`${id}-leads`}
          value={leadsValue(option)}
          onChange={(e) => onChange(leadsPatch(e.target.value))}
        >
          <option value="next">Next step</option>
          <option value="pause">Pause the guide</option>
          {steps.map((other, n) =>
            other.id === step.id ? null : (
              <option key={other.id} value={`${GOTO_PREFIX}${other.id}`}>
                {`Go to step ${n + 1}: ${other.title.trim() || 'Untitled step'}`}
              </option>
            ),
          )}
        </select>
      </div>
      {option.leads === 'pause' && (
        <>
          <Field
            id={`${id}-pause-title`}
            label={`${name} pause heading`}
            value={option.pauseTitle}
            onChange={(pauseTitle) => onChange({ pauseTitle })}
          />
          <Field
            id={`${id}-pause-text`}
            label={`${name} pause text`}
            hint="One paragraph per line."
            kind="textarea"
            value={option.pauseBody}
            onChange={(pauseBody) => onChange({ pauseBody })}
          />
        </>
      )}
      <button
        type="button"
        className="admin-btn admin-btn--light"
        disabled={!canRemove}
        onClick={onRemove}
      >
        {`Remove answer ${index + 1} from step ${stepNumber}`}
      </button>
    </div>
  );
}

function QuestionAnswers({ step, stepNumber, steps, error, onStepChange }) {
  const setOptions = (options) => onStepChange({ options });
  return (
    <fieldset className="admin-checks">
      <legend>{`Step ${stepNumber} answers`}</legend>
      <span className="admin-hint">
        Students pick one. Each answer can go on, jump to a step, or pause the guide.
      </span>
      {step.options.map((option, index) => (
        <AnswerEditor
          // Answers have no id until saved, so their position is their key.
          key={index}
          step={step}
          stepNumber={stepNumber}
          index={index}
          steps={steps}
          canRemove={step.options.length > 1}
          onChange={(patch) =>
            setOptions(step.options.map((o, i) => (i === index ? { ...o, ...patch } : o)))
          }
          onRemove={() => setOptions(step.options.filter((_, i) => i !== index))}
        />
      ))}
      <button
        type="button"
        className="admin-btn admin-btn--light"
        disabled={step.options.length >= MAX_ANSWERS}
        onClick={() => setOptions([...step.options, emptyOption()])}
      >
        <PlusIcon />
        {`Add an answer to step ${stepNumber}`}
      </button>
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
}

function LinkFields({ step, stepNumber, error, onStepChange }) {
  const setLink = (patch) => onStepChange({ link: { ...step.link, ...patch } });
  const fromVariants = Boolean(step.extra.variesBy);
  return (
    <>
      <Field
        id={`step-${stepNumber}-link-label`}
        label={`Step ${stepNumber} link text`}
        hint={
          fromVariants
            ? 'Optional here: this step’s answer-specific wording brings its own links.'
            : undefined
        }
        value={step.link.label}
        onChange={(label) => setLink({ label })}
      />
      <Field
        id={`step-${stepNumber}-link-url`}
        label={`Step ${stepNumber} link address`}
        kind="url"
        value={step.link.url}
        error={error}
        onChange={(url) => setLink({ url })}
      />
    </>
  );
}

function TypeFields({ step, stepNumber, steps, errors, onStepChange }) {
  const key = (part) => `step-${stepNumber - 1}-${part}`;
  if (step.type === 'question') {
    return (
      <QuestionAnswers
        step={step}
        stepNumber={stepNumber}
        steps={steps}
        error={errors[key('options')]}
        onStepChange={onStepChange}
      />
    );
  }
  if (step.type === 'checklist') {
    return (
      <div className="admin-field">
        <label className="admin-form__check">
          <input
            type="checkbox"
            checked={step.requireAll}
            onChange={(e) => onStepChange({ requireAll: e.target.checked })}
          />
          {`Step ${stepNumber}: every document must be ticked`}
        </label>
        <span className="admin-hint">
          Uses the task’s own documents, ticked on the same list as the task page. Leave it off to
          keep the list as a reminder.
        </span>
      </div>
    );
  }
  if (step.type === 'link_out') {
    return (
      <LinkFields
        step={step}
        stepNumber={stepNumber}
        error={errors[key('link')]}
        onStepChange={onStepChange}
      />
    );
  }
  return null;
}

function SourceFields({ step, stepNumber, error, onStepChange }) {
  const setSource = (patch) => onStepChange({ source: { ...step.source, ...patch } });
  const id = `step-${stepNumber}-source`;
  return (
    <div className="admin-guide-source">
      <Field
        id={`${id}-label`}
        label={`Step ${stepNumber} source name`}
        value={step.source.label}
        onChange={(label) => setSource({ label })}
      />
      <Field
        id={`${id}-url`}
        label={`Step ${stepNumber} source link`}
        kind="url"
        value={step.source.url}
        onChange={(url) => setSource({ url })}
      />
      <Field
        id={`${id}-date`}
        label={`Step ${stepNumber} last checked`}
        kind="date"
        value={step.source.last_verified_at}
        error={error}
        onChange={(date) => setSource({ last_verified_at: date })}
      />
    </div>
  );
}

function StepActions({ number, total, onMove, onRemove }) {
  return (
    <div className="admin-guide-step__actions">
      <button
        type="button"
        className="admin-btn admin-btn--light"
        disabled={number === 1}
        onClick={() => onMove(-1)}
      >
        {`Move step ${number} up`}
      </button>
      <button
        type="button"
        className="admin-btn admin-btn--light"
        disabled={number === total}
        onClick={() => onMove(1)}
      >
        {`Move step ${number} down`}
      </button>
      <button
        type="button"
        className="admin-btn admin-btn--light"
        disabled={total === 1}
        onClick={onRemove}
      >
        {`Remove step ${number}`}
      </button>
    </div>
  );
}

function StepEditor({ step, index, steps, errors, onStepChange, onMove, onRemove }) {
  const number = index + 1;
  const key = (part) => `step-${index}-${part}`;
  const isLast = number === steps.length;
  return (
    <fieldset className="admin-panel admin-guide-step">
      <legend className="admin-panel__title">{`Step ${number}`}</legend>
      {isLast && <p className="admin-hint">The last step: students see Finish guide here.</p>}
      <div className="admin-field">
        <label htmlFor={`step-${number}-type`}>{`Step ${number} type`}</label>
        <select
          id={`step-${number}-type`}
          value={step.type}
          onChange={(e) => onStepChange({ type: e.target.value })}
        >
          {STEP_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        {errors[key('type')] && <span role="alert">{errors[key('type')]}</span>}
      </div>
      <Field
        id={`step-${number}-title`}
        label={`Step ${number} title`}
        value={step.title}
        error={errors[key('title')]}
        onChange={(title) => onStepChange({ title })}
      />
      <Field
        id={`step-${number}-text`}
        label={`Step ${number} text`}
        hint="One paragraph per line."
        kind="textarea"
        value={step.body}
        onChange={(body) => onStepChange({ body })}
      />
      {step.extra.variesBy && (
        <p className="admin-hint">
          This step also has wording for each answer to an earlier question. It is kept as it is.
        </p>
      )}
      <TypeFields
        step={step}
        stepNumber={number}
        steps={steps}
        errors={errors}
        onStepChange={onStepChange}
      />
      <SourceFields
        step={step}
        stepNumber={number}
        error={errors[key('source')]}
        onStepChange={onStepChange}
      />
      <StepActions number={number} total={steps.length} onMove={onMove} onRemove={onRemove} />
    </fieldset>
  );
}

// Answers that jumped to a removed step carry on to the next step instead.
function withoutStep(steps, index) {
  const removedId = steps[index].id;
  return steps
    .filter((_, i) => i !== index)
    .map((step) => ({
      ...step,
      options: step.options.map((o) =>
        o.leads === 'goto' && o.goTo === removedId ? { ...o, leads: 'next', goTo: '' } : o,
      ),
    }));
}

function moved(steps, index, offset) {
  const next = [...steps];
  [next[index], next[index + offset]] = [next[index + offset], next[index]];
  return next;
}

function useGuideSteps(setForm) {
  const setSteps = (change) => setForm((f) => ({ ...f, steps: change(f.steps) }));
  return {
    change: (index, patch) =>
      setSteps((steps) => steps.map((s, i) => (i === index ? { ...s, ...patch } : s))),
    move: (index, offset) => setSteps((steps) => moved(steps, index, offset)),
    remove: (index) => setSteps((steps) => withoutStep(steps, index)),
    add: () => setSteps((steps) => [...steps, emptyStep(steps.map((s) => s.id))]),
  };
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
