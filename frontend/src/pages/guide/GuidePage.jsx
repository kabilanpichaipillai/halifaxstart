import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, checklistApi, guideApi } from '../../api';
import Loader from '../../components/Loader';
import { formatShortDate } from '../../checklist/rules';
import { nextStep, PAUSED, previousStep } from '../../guides/flow';
import { todayInHalifax } from '../../utils/dates';
import {
  GuideProgress,
  Paragraphs,
  SourceLine,
  STEP_TITLE_ID,
  StepControls,
  stepContent,
} from './GuideParts';

const SAVE_ERROR = 'Something went wrong. Please try again.';

// '{deadline}' in step text becomes the student's SIN due date (#24 step 1).
function deadlineLine(dueDate, today) {
  if (!dueDate) return null;
  const date = formatShortDate(dueDate, today);
  return dueDate < today ? `Your deadline was ${date}.` : `Your deadline is ${date}.`;
}

function fillDeadline(lines, dueDate, today) {
  return lines
    .map((line) => (line === '{deadline}' ? deadlineLine(dueDate, today) : line))
    .filter(Boolean);
}

// "A", "A and B", "A, B and C".
function listOfTitles(tasks) {
  const titles = tasks.map((task) => task.title);
  return titles.length < 2
    ? titles.join('')
    : `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}`;
}

/** Focuses the screen's heading whenever `key` changes, so screen readers announce each step. */
function useFocusOnChange(key) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
  }, [key]);
  return ref;
}

function NoGuide({ taskId }) {
  return (
    <div className="guide">
      <h1 className="screen__title">This task doesn&apos;t have a guide</h1>
      <Link
        className="button button--secondary button--link guide__inline-button"
        to={`/tasks/${taskId}`}
      >
        Back to the task
      </Link>
    </div>
  );
}

/**
 * #23/#24 guide player (wireframes pp. 30–35): one step at a time with Back, Next and "Save and
 * finish later". Answers and the step are saved as the student goes, so the guide reopens where
 * they left it. A "no study permit" answer pauses it; finishing marks the task Applied.
 */
export default function GuidePage() {
  const { taskId: rawId } = useParams();
  const taskId = Number(rawId);
  const navigate = useNavigate();
  const [today] = useState(todayInHalifax);
  const [state, setState] = useState({ status: 'loading' });
  const [progress, setProgress] = useState(null);
  const [unlocked, setUnlocked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const headingRef = useFocusOnChange(progress && `${progress.status}:${progress.step}`);

  useEffect(() => {
    let active = true;
    Promise.all([guideApi.getGuide(taskId), checklistApi.getTask(taskId)])
      .then(([guide, task]) => {
        if (!active) return;
        setState({ status: 'ready', guide, task });
        setProgress(guide.progress);
      })
      .catch((caught) => {
        if (!active) return;
        const missing = caught instanceof ApiError && caught.status === 404;
        setState({ status: missing ? 'no_guide' : 'error' });
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  if (state.status === 'loading') return <Loader label="Loading the guide…" />;
  if (state.status === 'no_guide') return <NoGuide taskId={rawId} />;
  if (state.status === 'error') {
    return (
      <p className="alert alert--error" role="alert">
        We couldn&apos;t load the guide. Please try again.
      </p>
    );
  }

  const { guide, task } = state;
  const total = guide.steps.length;
  const index = guide.steps.findIndex((item) => item.id === progress.step);
  const step = guide.steps[index];

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch {
      setError(SAVE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  const save = (stepId, answers) =>
    run(async () => setProgress(await guideApi.saveProgress(taskId, { step: stepId, answers })));

  function choose(value) {
    setProgress({ ...progress, answers: { ...progress.answers, [step.id]: value } });
  }

  function handleNext() {
    const target = nextStep(guide, step.id, progress.answers);
    if (target === null) return;
    if (target === guide.steps.at(-1).id) {
      run(async () => {
        const result = await guideApi.finishGuide(taskId);
        setUnlocked(result.unlocked);
        setProgress({ ...progress, step: target, status: 'completed' });
      });
      return;
    }
    // A pausing answer is saved on this step; the guide then shows the paused screen.
    save(target === PAUSED ? step.id : target, progress.answers);
  }

  function handleTick(item, ticked) {
    const others = progress.ticked.filter((id) => id !== item);
    setProgress({ ...progress, ticked: ticked ? [...others, item] : others });
    run(async () => setProgress(await guideApi.tickItem(taskId, item, ticked)));
  }

  function handleSaveLater() {
    run(async () => {
      await guideApi.saveProgress(taskId, { step: step.id, answers: progress.answers });
      navigate(`/tasks/${taskId}`);
    });
  }

  function handleChangeAnswer() {
    const answers = { ...progress.answers };
    delete answers[step.id];
    save(step.id, answers);
  }

  const errorAlert = error && (
    <p className="alert alert--error" role="alert">
      {error}
    </p>
  );

  if (progress.status === 'paused') {
    const { pause } = step.options.find((option) => option.value === progress.answers[step.id]);
    return (
      <div className="guide">
        <GuideProgress
          title={guide.title}
          label={`Paused at step ${index + 1}`}
          current={index + 1}
          total={total}
        />
        <h1 className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
          {pause.title}
        </h1>
        <Paragraphs lines={pause.body} />
        <a
          className="button button--primary button--link"
          href={pause.link.url}
          target="_blank"
          rel="noreferrer"
        >
          {pause.link.label}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
        {errorAlert}
        <div className="guide__actions guide__actions--end">
          <button
            type="button"
            className="button button--secondary"
            onClick={handleChangeAnswer}
            disabled={busy}
          >
            Change my answer
          </button>
          <Link className="button button--secondary button--link" to={`/tasks/${taskId}`}>
            Back to the task
          </Link>
        </div>
      </div>
    );
  }

  const { title, body, content } = stepContent(step, progress.answers);
  const lines = fillDeadline(body, task.due_date, today);

  if (progress.status === 'completed') {
    const first = unlocked?.[0];
    return (
      <div className="guide">
        {unlocked && (
          <p className="alert alert--success guide__finished" role="status">
            {guide.finished_message}
            {unlocked.length > 0 &&
              ` ${listOfTitles(unlocked)} ${unlocked.length === 1 ? 'is' : 'are'} unlocked.`}
          </p>
        )}
        <h1 className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
          {title}
        </h1>
        <Paragraphs lines={lines} />
        <SourceLine source={step.source} today={today} />
        <div className="guide__actions guide__actions--end">
          {first && (
            <Link className="button button--primary button--link" to={`/tasks/${first.id}`}>
              Go to {first.title}
            </Link>
          )}
          <Link className="button button--secondary button--link" to="/checklist">
            Back to checklist
          </Link>
        </div>
      </div>
    );
  }

  const answered = step.type !== 'question' || Boolean(progress.answers[step.id]);

  return (
    <div className="guide">
      <GuideProgress
        title={guide.title}
        label={`Step ${index + 1} of ${total}`}
        current={index + 1}
        total={total}
      />
      <h1 id={STEP_TITLE_ID} className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
        {title}
      </h1>
      <Paragraphs lines={lines} />
      <StepControls
        step={step}
        content={content}
        answers={progress.answers}
        ticked={progress.ticked}
        place={task.place}
        today={today}
        onChoose={choose}
        onTick={handleTick}
      />
      <SourceLine source={step.source} today={today} />
      {errorAlert}
      <div className="guide__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={() => save(previousStep(guide, step.id), progress.answers)}
          disabled={index === 0 || busy}
        >
          Back
        </button>
        <button
          type="button"
          className="link-button guide__later"
          onClick={handleSaveLater}
          disabled={busy}
        >
          Save and finish later
        </button>
        <button
          type="button"
          className="button button--primary"
          onClick={handleNext}
          disabled={!answered || busy}
        >
          {step.nextLabel ?? 'Next'}
        </button>
      </div>
    </div>
  );
}
