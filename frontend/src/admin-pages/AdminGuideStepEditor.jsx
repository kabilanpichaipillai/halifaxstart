import { emptyStep, STEP_TYPES } from '../validation/guide';
import { Field, LinkFields, QuestionAnswers, SourceFields } from './AdminGuideFields';

/*
 * #179: one step of the guide editor (A9, #110) and the hook that edits the list of steps, split
 * out of AdminGuideFormPage.jsx so neither file is too long (Insufficient modularization).
 */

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

export function StepEditor({ step, index, steps, errors, onStepChange, onMove, onRemove }) {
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

/** Change, move, remove and add steps in the form held by setForm. */
export function useGuideSteps(setForm) {
  const setSteps = (change) => setForm((f) => ({ ...f, steps: change(f.steps) }));
  return {
    change: (index, patch) =>
      setSteps((steps) => steps.map((s, i) => (i === index ? { ...s, ...patch } : s))),
    move: (index, offset) => setSteps((steps) => moved(steps, index, offset)),
    remove: (index) => setSteps((steps) => withoutStep(steps, index)),
    add: () => setSteps((steps) => [...steps, emptyStep(steps.map((s) => s.id))]),
  };
}
