import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { checklistApi } from '../api';
import AddTaskDialog from '../components/AddTaskDialog';
import BackLink from '../components/BackToChecklist';
import ConfirmDialog from '../components/ConfirmDialog';
import StatusSelector from '../components/StatusSelector';
import Loader from '../components/Loader';
import { usePersonalTask } from '../hooks/usePersonalTask';
import { deadlineState, formatDue, STATUS_LABELS } from '../checklist/rules';
import { todayInHalifax } from '../utils/dates';

// The status selector's changes, saved one at a time. statusMessage is { kind: 'success' | 'error',
// text } under the selector, or null.
function usePersonalStatus(task, updateTask) {
  const [statusMessage, setStatusMessage] = useState(null);
  // Only the newest change may show its result, if the student clicks quickly.
  const latestChange = useRef(0);

  async function changeStatus(next) {
    const previous = task.status;
    const change = ++latestChange.current;
    updateTask((current) => ({ ...current, status: next }));
    setStatusMessage(null);
    try {
      await checklistApi.updatePersonalTaskStatus(task.id, next);
    } catch {
      if (change !== latestChange.current) return;
      updateTask((current) => ({ ...current, status: previous }));
      setStatusMessage({ kind: 'error', text: "We couldn't save that. Please try again." });
      return;
    }
    if (change !== latestChange.current) return;
    setStatusMessage({ kind: 'success', text: `Status saved: ${STATUS_LABELS[next]}.` });
  }

  return { statusMessage, setStatusMessage, changeStatus };
}

function PersonalLoadState({ status, retry }) {
  if (status === 'loading') {
    return (
      <div className="task-page">
        <BackLink />
        <Loader label="Loading your task…" />
      </div>
    );
  }
  if (status === 'not_found') {
    // Same message for a deleted task and someone else's, so it never hints that one exists.
    return (
      <div className="task-page">
        <BackLink />
        <h1 className="task-page__title">We can&apos;t find this task</h1>
        <p className="screen__text">It may have been deleted. Tasks you add are only visible to you.</p>
      </div>
    );
  }
  return (
    <div className="task-page">
      <BackLink />
      <h1 className="visually-hidden">Personal task</h1>
      <p className="alert alert--error" role="alert">
        We couldn&apos;t load this task.
      </p>
      <button type="button" className="button button--secondary checklist__retry" onClick={retry}>
        Retry
      </button>
    </div>
  );
}

function PersonalHeader({ task, today, statusMessage, onChange }) {
  const state = deadlineState(task, today);
  return (
    <header className="task-page__header">
      <div className="task-page__heading">
        <h1 className="task-page__title">{task.title}</h1>
        <span className="tag">Personal</span>
      </div>
      <p className="task-page__meta">
        <span className={`task-row__due task-row__due--${state}`}>{formatDue(task, today)}</span>
        {state === 'overdue' && <span className="chip chip--overdue">Overdue</span>}
        <span aria-hidden="true"> · </span>
        <span>Only you can see this task.</span>
      </p>
      {/* Personal tasks are never applications, so no Applied. */}
      <StatusSelector value={task.status} isApplication={false} onChange={onChange} />
      <p
        className={
          statusMessage ? `alert alert--${statusMessage.kind} task-page__status-message` : 'checklist__notice'
        }
        role="status"
      >
        {statusMessage?.text}
      </p>
    </header>
  );
}

function Notes({ notes }) {
  return (
    <section className="task-page__section" aria-labelledby="task-notes-heading">
      <h2 id="task-notes-heading" className="task-page__section-title">
        Notes
      </h2>
      {notes ? (
        <p className="task-page__notes">{notes}</p>
      ) : (
        <p className="screen__text screen__text--muted">No notes.</p>
      )}
    </section>
  );
}

function TaskActions({ editButton, deleteButton, onOpen }) {
  return (
    <div className="task-page__actions">
      <button
        ref={editButton}
        type="button"
        className="button button--secondary task-page__action"
        aria-haspopup="dialog"
        onClick={() => onOpen('edit')}
      >
        Edit
      </button>
      <button
        ref={deleteButton}
        type="button"
        className="button button--secondary task-page__action"
        aria-haspopup="dialog"
        onClick={() => onOpen('delete')}
      >
        Delete
      </button>
    </div>
  );
}

/**
 * #21 Personal task (wireframe p. 26): a simpler page than a library task. Title, due date, notes
 * and the status selector (Not started · In progress · Done); no Applied, office or source. Edit
 * reopens the Add a task form, filled in; Delete asks once before removing the task.
 */
export default function PersonalTaskPage() {
  const { taskId } = useParams();
  const navigate = useNavigate();
  const { status, task, retry, updateTask } = usePersonalTask(taskId);
  // null | 'edit' | 'delete': which dialog is open.
  const [dialog, setDialog] = useState(null);
  const editButton = useRef(null);
  const deleteButton = useRef(null);
  const [today] = useState(todayInHalifax);
  const { statusMessage, setStatusMessage, changeStatus } = usePersonalStatus(task, updateTask);

  function closeDialog() {
    // Back to the button that opened it.
    (dialog === 'delete' ? deleteButton : editButton).current?.focus();
    setDialog(null);
  }

  async function saveEdit(values) {
    const saved = await checklistApi.updatePersonalTask(task.id, values);
    updateTask(() => saved);
    setStatusMessage({ kind: 'success', text: 'Changes saved.' });
  }

  async function deleteTask() {
    await checklistApi.deletePersonalTask(task.id);
    // Replace, so Back doesn't return to a task that's gone.
    navigate('/checklist', { replace: true, state: { deletedTitle: task.title } });
  }

  if (status !== 'ready') return <PersonalLoadState status={status} retry={retry} />;

  return (
    <article className="task-page">
      <BackLink />
      <PersonalHeader task={task} today={today} statusMessage={statusMessage} onChange={changeStatus} />
      <Notes notes={task.notes} />
      <TaskActions editButton={editButton} deleteButton={deleteButton} onOpen={setDialog} />

      {dialog === 'edit' && <AddTaskDialog task={task} onSave={saveEdit} onClose={closeDialog} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="Delete this task?"
          message={`"${task.title}" will be removed from your checklist. You can't undo this.`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          errorText="We couldn't delete your task. Please try again."
          onConfirm={deleteTask}
          onCancel={closeDialog}
        />
      )}
    </article>
  );
}
