import { Link } from 'react-router-dom';
import ConfirmDialog from './ConfirmDialog';

/**
 * #20 (wireframe p. 24): opening a locked task from the checklist asks first. It lists what to
 * finish, each one a link, but never stops the student: "Open anyway" goes to the task.
 */
export default function LockedTaskDialog({ task, onOpen, onCancel }) {
  const one = task.blocked_by.length === 1;

  return (
    <ConfirmDialog
      title={`${task.title} is locked`}
      message={
        <>
          <p className="dialog__text">{one ? 'Finish this task first:' : 'Finish these tasks first:'}</p>
          <ul className="locked-dialog__list">
            {task.blocked_by.map((blocker) => (
              <li key={blocker.id}>
                <Link className="link" to={`/tasks/${blocker.id}`}>
                  {blocker.title}
                </Link>
              </li>
            ))}
          </ul>
          <p className="dialog__text">
            It unlocks once {one ? 'it is' : 'they are'} Done or Applied. You can still open it now
            and change its status.
          </p>
        </>
      }
      confirmLabel="Open anyway"
      busyLabel="Opening…"
      onConfirm={onOpen}
      onCancel={onCancel}
    />
  );
}
