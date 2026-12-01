import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, checklistApi, guideApi } from '../../api';
import Loader from '../../components/Loader';
import { formatShortDate } from '../../checklist/rules';
import { canContinue, FINISH, nextStep, PAUSED, previousStep, stepFor } from '../../guides/flow';
import { todayInHalifax } from '../../utils/dates';
import {
  GuideActions,
  GuideProgress,
  Paragraphs,
  SourceLine,
  STEP_TITLE_ID,
  StepControls,
} from './GuideParts';
import { NOT_FOUND } from '../../api/statusCodes';

const SAVE_ERROR = 'Something went wrong. Please try again.';
const TICK_ERROR = "We couldn't save that tick. Please try again.";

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

/** Focuses the screen's heading whenever `key` changes, so screen readers announce each screen. */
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

// p. 32: the guide stops here; it reopens on step 2 so the student can answer again.
function PausedScreen({ guide, index, pause, taskId, headingRef }) {
  return (
    <div className="guide">
      <GuideProgress
        title={guide.title}
        label={`Paused at step ${index + 1}`}
        current={index + 1}
        total={guide.steps.length}
      />
      <h1 className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
        {pause.title}
      </h1>
      <Paragraphs lines={pause.body} />
      <div className="guide__actions guide__actions--end">
        {pause.link && (
          <a
            className="button button--primary button--link"
            href={pause.link.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {pause.link.label}
          </a>
        )}
        {pause.task && (
          <Link
            className={`button ${pause.link ? 'button--secondary' : 'button--primary'} button--link`}
            to={`/tasks/${pause.task.id}`}
          >
            Go to {pause.task.title}
          </Link>
        )}
        <Link className="button button--secondary button--link" to={`/tasks/${taskId}`}>
          {guide.back_label}
        </Link>
      </div>
    </div>
  );
}

// p. 35: green banner naming what just unlocked, then where to go next.
function FinishedScreen({ guide, unlocked, headingRef }) {
  const first = unlocked?.[0];
  return (
    <div className="guide">
      {unlocked && (
        <p className="alert alert--success guide__finished" role="status">
          <span aria-hidden="true">✓ </span>
          {guide.finished_message}
          {unlocked.length > 0 &&
            ` ${listOfTitles(unlocked)} ${unlocked.length === 1 ? 'is' : 'are'} unlocked.`}
        </p>
      )}
      <h1 className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
        {guide.finished_title}
      </h1>
      <Paragraphs lines={guide.finished_body} />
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

/**
 * #23/#24 guide player (wireframes pp. 30–35): one step at a time with Back, Next and "Save and
 * finish later". Answers and the step are saved as the student goes, so the guide reopens where
 * they left it. "Not yet" to the study permit pauses it. Steps 4 and 5 show the version for the
 * method chosen on step 3 (online or in person), so going Back and changing it changes them.
 * Finish guide on the last screen marks the task Applied (#24).
 */
// The guide, the task (for its documents and deadline) and the student's progress.
function useGuideData(taskId) {
  const [loaded, setLoaded] = useState({ status: 'loading' });
  const [task, setTask] = useState(null);
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([guideApi.getGuide(taskId), checklistApi.getTask(taskId)])
      .then(([guide, taskDetails]) => {
        if (!active) return;
        setLoaded({ status: 'ready', guide });
        setTask(taskDetails);
        setProgress(guide.progress);
      })
      .catch((caught) => {
        if (!active) return;
        const missing = caught instanceof ApiError && caught.status === NOT_FOUND;
        setLoaded({ status: missing ? 'no_guide' : 'error' });
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  return { loaded, task, setTask, progress, setProgress };
}

/*
 * What the buttons on a step do. Each saves through run(), which shows `busy` and an error message;
 * `state` holds what the page keeps (progress, task, the setters) for the step on screen.
 */
function guideActions({ guide, step, taskId, navigate, state }) {
  const { progress, setProgress, task, setTask, setBusy, setError, setUnlocked, setJustPaused } = state;

  async function run(action, message = SAVE_ERROR) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const saveStep = (stepId) => guideApi.saveProgress(taskId, { step: stepId, answers: progress.answers });

  function choose(value) {
    setProgress({ ...progress, answers: { ...progress.answers, [step.id]: value } });
  }

  function handleNext() {
    const target = nextStep(guide, step.id, progress.answers);
    if (target === null) return;
    run(async () => {
      if (target === FINISH) {
        await saveStep(step.id);
        const result = await guideApi.finishGuide(taskId);
        setUnlocked(result.unlocked);
        setProgress({ ...progress, status: 'completed' });
        return;
      }
      // A pausing answer is saved on this step; the paused screen shows next.
      setProgress(await saveStep(target === PAUSED ? step.id : target));
      setJustPaused(target === PAUSED);
    });
  }

  function handleBack() {
    run(async () => setProgress(await saveStep(previousStep(guide, step.id, progress.answers))));
  }

  function handleSaveLater() {
    run(async () => {
      await saveStep(step.id);
      navigate(`/tasks/${taskId}`);
    });
  }

  // p. 33: the same ticks as the task page; a tick that fails to save goes back.
  function handleTick(document, ticked) {
    const before = task.ticked_documents;
    const others = before.filter((name) => name !== document);
    setTask({ ...task, ticked_documents: ticked ? [...others, document] : others });
    run(async () => {
      try {
        const saved = await checklistApi.setDocumentTick(taskId, document, ticked);
        setTask((current) => ({ ...current, ticked_documents: saved.ticked_documents }));
      } catch (caught) {
        setTask((current) => ({ ...current, ticked_documents: before }));
        throw caught;
      }
    }, TICK_ERROR);
  }

  return { choose, handleNext, handleBack, handleSaveLater, handleTick };
}

// While the guide loads, or when there is none or it failed: the screen to show instead of a step.
function loadScreen(loaded, rawId) {
  if (loaded.status === 'loading') return <Loader label="Loading the guide…" />;
  if (loaded.status === 'no_guide') return <NoGuide taskId={rawId} />;
  if (loaded.status !== 'error') return null;
  return (
    <p className="alert alert--error" role="alert">
      We couldn&apos;t load the guide. Please try again.
    </p>
  );
}

// The finished screen, or the pause screen right after a pausing answer; null shows the step.
function endScreen({ guide, step, index, progress, justPaused, unlocked, taskId, headingRef }) {
  if (progress.status === 'completed') {
    return <FinishedScreen guide={guide} unlocked={unlocked} headingRef={headingRef} />;
  }
  if (progress.status !== 'paused' || !justPaused) return null;
  const { pause } = step.options.find((option) => option.value === progress.answers[step.id]);
  return <PausedScreen guide={guide} index={index} pause={pause} taskId={taskId} headingRef={headingRef} />;
}

export default function GuidePage() {
  const { taskId: rawId } = useParams();
  const taskId = Number(rawId);
  const navigate = useNavigate();
  const [today] = useState(todayInHalifax);
  const { loaded, task, setTask, progress, setProgress } = useGuideData(taskId);
  // The pause screen shows right after the answer; a reopened paused guide asks step 2 again.
  const [justPaused, setJustPaused] = useState(false);
  const [unlocked, setUnlocked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const headingRef = useFocusOnChange(progress && `${progress.status}:${progress.step}:${justPaused}`);

  const loadProblem = loadScreen(loaded, rawId);
  if (loadProblem) return loadProblem;

  const { guide } = loaded;
  const total = guide.steps.length;
  const index = guide.steps.findIndex((item) => item.id === progress.step);
  const step = stepFor(guide.steps[index], progress.answers);

  const end = endScreen({ guide, step, index, progress, justPaused, unlocked, taskId, headingRef });
  if (end) return end;

  const state = { progress, setProgress, task, setTask, setBusy, setError, setUnlocked, setJustPaused };
  const actions = guideActions({ guide, step, taskId, navigate, state });

  return (
    <div className="guide">
      <GuideProgress title={guide.title} label={`Step ${index + 1} of ${total}`} current={index + 1} total={total} />
      <h1 id={STEP_TITLE_ID} className="screen__title guide__title" tabIndex={-1} ref={headingRef}>
        {step.title}
      </h1>
      <Paragraphs lines={fillDeadline(step.body, task.due_date, today)} />
      <StepControls
        step={step}
        task={task}
        answers={progress.answers}
        today={today}
        onChoose={actions.choose}
        onTick={actions.handleTick}
      />
      <SourceLine source={step.source} today={today} />
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      <GuideActions
        canGoBack={index > 0}
        canGoNext={canContinue(step, progress.answers, task)}
        finishing={Boolean(step.finish)}
        busy={busy}
        onBack={actions.handleBack}
        onSaveLater={actions.handleSaveLater}
        onNext={actions.handleNext}
      />
    </div>
  );
}
