import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AddTaskDialog from '../components/AddTaskDialog';
import ChecklistGroup from '../components/ChecklistGroup';
import Loader from '../components/Loader';
import LockedTaskDialog from '../components/LockedTaskDialog';
import NextStepToast from '../components/NextStepToast';
import { taskPath } from '../components/TaskRow';
import { useChecklist } from '../hooks/useChecklist';
import { groupTasks, progress } from '../checklist/rules';
import { readHideCompleted, saveHideCompleted } from '../checklist/preferences';
import { todayInHalifax } from '../utils/dates';
import { PERCENT } from '../utils/numbers';

// Every group starts open (the wireframe had Explore and Later closed); each can still be closed.
const INITIALLY_OPEN = { do_now: true, do_soon: true, explore: true, later: true };

const NOTICE_CLASSES = { info: 'alert--warning', error: 'alert--error', success: 'alert--success' };

/**
 * #17 checklist home (wireframe p. 21): the first screen after log in and onboarding. Greeting,
 * "X of Y done" with a progress bar, Hide completed, Add a task, then the four groups.
 */
export default function ChecklistPage() {
  const {
    status,
    tasks,
    displayName,
    notice,
    retry,
    toggleDone,
    addPersonalTask,
    nextStep,
    dismissNextStep,
  } = useChecklist();
  // #21: the personal task page sends the title of a task it just deleted.
  const location = useLocation();
  const navigate = useNavigate();
  const [deletedTitle] = useState(() => location.state?.deletedTitle ?? null);
  useEffect(() => {
    // Forget it, so a reload doesn't say it again.
    if (location.state?.deletedTitle) navigate('.', { replace: true, state: null });
  }, [location.state, navigate]);
  const shownNotice =
    notice ?? (deletedTitle ? { kind: 'success', text: `Deleted "${deletedTitle}".` } : null);
  const [today] = useState(todayInHalifax);
  const [hideCompleted, setHideCompleted] = useState(readHideCompleted);
  const [open, setOpen] = useState(INITIALLY_OPEN);
  const [adding, setAdding] = useState(false);
  const addButtonRef = useRef(null);
  // #20: the locked task being asked about, and the row link to return focus to.
  const [lockedTask, setLockedTask] = useState(null);
  const lockedOpener = useRef(null);

  function closeAddTask() {
    setAdding(false);
    // Back to where the student was.
    addButtonRef.current?.focus();
  }

  function askBeforeOpening(task, link) {
    lockedOpener.current = link;
    setLockedTask(task);
  }

  function cancelLockedTask() {
    setLockedTask(null);
    lockedOpener.current?.focus();
  }

  function changeHideCompleted(event) {
    setHideCompleted(event.target.checked);
    saveHideCompleted(event.target.checked);
  }

  // One heading for every state, so it stays put (for screen readers) when loading finishes.
  return (
    <div className="checklist">
      <h1 className="visually-hidden">My checklist</h1>
      <ChecklistBody
        status={status}
        tasks={tasks}
        displayName={displayName}
        notice={shownNotice}
        retry={retry}
        toggleDone={toggleDone}
        today={today}
        hideCompleted={hideCompleted}
        onHideCompletedChange={changeHideCompleted}
        open={open}
        setOpen={setOpen}
        addButtonRef={addButtonRef}
        onAddTask={() => setAdding(true)}
        onOpenLocked={askBeforeOpening}
      />
      {nextStep && <NextStepToast nextStep={nextStep} onDismiss={dismissNextStep} />}
      {adding && <AddTaskDialog onSave={addPersonalTask} onClose={closeAddTask} />}
      {lockedTask && (
        <LockedTaskDialog
          task={lockedTask}
          onOpen={() => navigate(taskPath(lockedTask))}
          onCancel={cancelLockedTask}
        />
      )}
    </div>
  );
}

// What the checklist shows while it loads, before onboarding is finished, or when loading failed.
function ChecklistStatusView({ status, retry }) {
  if (status === 'loading') return <Loader label="Loading your checklist…" />;
  if (status === 'needs_onboarding') {
    return (
      <>
        <p className="checklist__greeting">Hi there</p>
        <p className="screen__text">
          Answer five quick questions and we&apos;ll build a checklist for your school and arrival date.
        </p>
        <Link className="button button--primary button--link" to="/onboarding">
          Start the questions
        </Link>
      </>
    );
  }
  return (
    <>
      <p className="alert alert--error" role="alert">
        We couldn&apos;t load your checklist.
      </p>
      <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
        Retry
      </button>
    </>
  );
}

function ProgressBar({ done, total }) {
  return (
    <div className="checklist__progress">
      <span id="checklist-progress-label" className="checklist__progress-label">
        {done} of {total} done
      </span>
      <div
        className="checklist__progress-track"
        role="progressbar"
        aria-labelledby="checklist-progress-label"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div className="checklist__progress-fill" style={{ width: total ? `${(done / total) * PERCENT}%` : '0%' }} />
      </div>
    </div>
  );
}

function ChecklistHeader({ displayName, tasks, hideCompleted, onHideCompletedChange, addButtonRef, onAddTask }) {
  const { done, total } = progress(tasks);
  return (
    <div className="checklist__header">
      <div className="checklist__summary">
        <p className="checklist__greeting">{displayName ? `Hi ${displayName}` : 'Hi there'}</p>
        <ProgressBar done={done} total={total} />
      </div>
      <div className="checklist__tools">
        <label className="checkbox">
          <input
            type="checkbox"
            className="checkbox__input"
            checked={hideCompleted}
            onChange={onHideCompletedChange}
          />
          Hide completed
        </label>
        <button
          ref={addButtonRef}
          type="button"
          className="button button--secondary checklist__add"
          aria-haspopup="dialog"
          onClick={onAddTask}
        >
          Add a task
        </button>
      </div>
    </div>
  );
}

function ChecklistBody(props) {
  const { status, tasks, notice, retry, toggleDone, today, hideCompleted, open, setOpen, onOpenLocked } = props;
  if (status !== 'ready') return <ChecklistStatusView status={status} retry={retry} />;

  const groups = groupTasks(tasks, today, { hideCompleted });
  return (
    <>
      <ChecklistHeader {...props} />

      <p className={notice ? `alert ${NOTICE_CLASSES[notice.kind]}` : 'checklist__notice'} role="status">
        {notice?.text}
      </p>

      {groups.map((group) => (
        <ChecklistGroup
          key={group.key}
          group={group}
          today={today}
          open={open[group.key]}
          onToggleOpen={() => setOpen((previous) => ({ ...previous, [group.key]: !previous[group.key] }))}
          onToggleDone={toggleDone}
          onOpenLocked={onOpenLocked}
        />
      ))}

      <p className="screen__text screen__text--muted checklist__hint">
        Missing a task you expected? Check your school and student type in{' '}
        <Link className="link" to="/profile">
          Profile
        </Link>
        .
      </p>
    </>
  );
}
