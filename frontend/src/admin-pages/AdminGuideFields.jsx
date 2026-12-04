import { PlusIcon } from './AdminIcons';
import { emptyOption, MAX_ANSWERS } from '../validation/guide';

/*
 * #179: the guide editor's fields (A9, #110), split out of AdminGuideFormPage.jsx so neither file
 * is too long (Insufficient modularization). AdminGuideStepEditor.jsx lays them out per step.
 */

// A "leads to" choice that jumps is kept in the select as goto:<step id>.
const GOTO_PREFIX = 'goto:';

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

/** One labelled input or textarea with its hint and error. */
export function Field({ id, label, value, onChange, error, hint, kind = 'text' }) {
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

export function QuestionAnswers({ step, stepNumber, steps, error, onStepChange }) {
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

export function LinkFields({ step, stepNumber, error, onStepChange }) {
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

export function SourceFields({ step, stepNumber, error, onStepChange }) {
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
