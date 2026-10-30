import RadioCardGroup from '../../components/RadioCardGroup';
import { hoursToday } from '../../checklist/places';
import { formatShortDate } from '../../checklist/rules';
import { stepVariant, visibleItems } from '../../guides/flow';

export const STEP_TITLE_ID = 'guide-step-title';

/** "SIN guide · Step 2 of 6" with a bar filled to that step (wireframes pp. 30–35). */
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
          style={{ width: `${(current / total) * 100}%` }}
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
  const options = step.options.map((option) => ({
    value: option.value,
    label: option.description ? (
      <span className="guide__option">
        <span className="guide__option-label">{option.label}</span>
        <span className="guide__option-description">{option.description}</span>
      </span>
    ) : (
      option.label
    ),
  }));
  return (
    <RadioCardGroup
      name={step.id}
      labelledBy={STEP_TITLE_ID}
      options={options}
      value={answers[step.id] ?? null}
      onChange={onChoose}
    />
  );
}

function ChecklistBody({ step, answers, ticked, onTick }) {
  return (
    <fieldset className="guide__checklist" aria-labelledby={STEP_TITLE_ID}>
      {visibleItems(step, answers).map((item) => (
        <label key={item.id} className="checkbox guide__checklist-item">
          <input
            type="checkbox"
            className="checkbox__input"
            checked={ticked.includes(item.id)}
            onChange={(event) => onTick(item.id, event.target.checked)}
          />
          {item.label}
        </label>
      ))}
    </fieldset>
  );
}

// In person: the office from Places until the visit pack (#55) exists.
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

function LinkOutBody({ content, place, today }) {
  return (
    <>
      {content.link && (
        <a
          className="button button--secondary button--link"
          href={content.link.url}
          target="_blank"
          rel="noreferrer"
        >
          {content.link.label}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      )}
      {content.showsPlace && place && <PlaceCard place={place} today={today} />}
      <p className="guide__note">We never ask for your SIN number, and we don&apos;t store it.</p>
    </>
  );
}

/** A step's title, text and its answer controls, by step type (info, question, checklist, link out). */
export function stepContent(step, answers) {
  const content = stepVariant(step, answers) ?? step;
  return { title: content.title, body: content.body ?? [], content };
}

export function StepControls({ step, content, answers, ticked, place, today, onChoose, onTick }) {
  if (step.type === 'question') {
    return <QuestionBody step={step} answers={answers} onChoose={onChoose} />;
  }
  if (step.type === 'checklist') {
    return <ChecklistBody step={step} answers={answers} ticked={ticked} onTick={onTick} />;
  }
  if (step.type === 'link_out') {
    return <LinkOutBody content={content} place={place} today={today} />;
  }
  return null;
}
