import RadioCardGroup from '../../components/RadioCardGroup';
import { hoursToday } from '../../checklist/places';
import { formatShortDate } from '../../checklist/rules';
import { PERCENT } from '../../utils/numbers';

export const STEP_TITLE_ID = 'guide-step-title';

/** "SIN guide · Step 2 of 6" with a bar filled to that step (wireframes pp. 30–34). */
export function GuideProgress({ title, label, current, total }) {
  return (
    <div className="guide__progress">
      <div className="guide__progress-text">
        <span className="guide__name">{title}</span>
        <span id="guide-progress-label">{label}</span>
      </div>
      <div
        className="onboarding-progress__track"
        role="progressbar"
        aria-labelledby="guide-progress-label"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
      >
        <div
          className="onboarding-progress__fill"
          style={{ width: `${(current / total) * PERCENT}%` }}
        />
      </div>
    </div>
  );
}

export function Paragraphs({ lines }) {
  return lines.map((line) => (
    <p key={line} className="screen__text guide__text">
      {line}
    </p>
  ));
}

/** Every step says where its facts come from and when they were last checked (#24). */
export function SourceLine({ source, today }) {
  return (
    <p className="guide__source">
      Source:{' '}
      <a className="link" href={source.url} target="_blank" rel="noreferrer">
        {source.label}
      </a>
      {' · '}Last checked {formatShortDate(source.last_verified_at, today)}
    </p>
  );
}

function QuestionBody({ step, answers, onChoose }) {
  return (
    <RadioCardGroup
      name={step.id}
      labelledBy={STEP_TITLE_ID}
      options={step.options.map(({ value, label }) => ({ value, label }))}
      value={answers[step.id] ?? null}
      onChange={onChoose}
    />
  );
}

// p. 33: the task's documents, ticked on the same list as the task page.
function ChecklistBody({ task, onTick }) {
  return (
    <fieldset className="guide__checklist" aria-labelledby={STEP_TITLE_ID}>
      {task.required_documents.map((document) => (
        <label key={document} className="checkbox guide__checklist-item">
          <input
            type="checkbox"
            className="checkbox__input"
            checked={task.ticked_documents.includes(document)}
            onChange={(event) => onTick(document, event.target.checked)}
          />
          {document}
        </label>
      ))}
    </fieldset>
  );
}

// The office from Places until the visit pack (#55) exists.
function PlaceCard({ place, today }) {
  return (
    <div className="guide__place">
      <p className="guide__place-name">{place.name}</p>
      <p className="guide__place-line">{place.address}</p>
      {place.phone && (
        <p className="guide__place-line">
          <a className="link" href={`tel:${place.phone.replace(/[^\d+]/g, '')}`}>
            {place.phone}
          </a>
        </p>
      )}
      <p className="guide__place-line">Hours today: {hoursToday(place, today)}</p>
    </div>
  );
}

// p. 34: a page in a new tab while the guide waits in this one; in person (#24) the office
// comes first.
function LinkOutBody({ link, place, today }) {
  return (
    <>
      {place && <PlaceCard place={place} today={today} />}
      <a
        className="button button--secondary button--link"
        href={link.url}
        target="_blank"
        rel="noreferrer"
      >
        {link.label}
        <span className="guide__external" aria-hidden="true">
          ↗
        </span>
        <span className="visually-hidden"> (opens in a new tab)</span>
      </a>
      <p className="guide__note">We never ask for your SIN number, and we don&apos;t store it.</p>
    </>
  );
}

/** A step's answer controls or extra content, by step type (info, question, checklist, link out). */
const STEP_BODIES = {
  question: ({ step, answers, onChoose }) => <QuestionBody step={step} answers={answers} onChoose={onChoose} />,
  checklist: ({ task, onTick }) => <ChecklistBody task={task} onTick={onTick} />,
  link_out: ({ step, task, today }) => (
    <LinkOutBody link={step.link} place={step.showsPlace ? task.place : null} today={today} />
  ),
};

export function StepControls(props) {
  const { step, task, today } = props;
  const body = Object.hasOwn(STEP_BODIES, step.type) ? STEP_BODIES[step.type] : null;
  if (body) return body(props);
  // An info step can show the office (place) the task is done at.
  if (step.showsPlace && task.place) return <PlaceCard place={task.place} today={today} />;
  return null;
}

/**
 * Back, "Save and finish later" and Next (Finish guide on the last screen), all off while a save
 * is running. Its own component so the guide page stays simple (#23 code quality).
 */
export function GuideActions({
  canGoBack,
  canGoNext,
  finishing,
  busy,
  onBack,
  onSaveLater,
  onNext,
}) {
  return (
    <div className="guide__actions">
      <button
        type="button"
        className="button button--secondary"
        onClick={onBack}
        disabled={!canGoBack || busy}
      >
        Back
      </button>
      <button
        type="button"
        className="link-button guide__later"
        onClick={onSaveLater}
        disabled={busy}
      >
        Save and finish later
      </button>
      <button
        type="button"
        className="button button--primary"
        onClick={onNext}
        disabled={!canGoNext || busy}
      >
        {finishing ? 'Finish guide' : 'Next'}
      </button>
    </div>
  );
}
