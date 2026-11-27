import { Link } from 'react-router-dom';
import { taskPath } from './TaskRow';

/**
 * #61 next-step toast: after a finished task unlocks others, names it and links each unlocked
 * task. It stays until dismissed (no timer, so nobody misses it while reading), and the same
 * list also goes out as one email when the student's next-step switch is on.
 * nextStep: { finished: 'Get a SIN', unlocked: [{ id, title }] }.
 */
export default function NextStepToast({ nextStep, onDismiss }) {
  return (
    <div className="toast" role="status" aria-label="Next steps">
      <span className="toast__icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
          <path
            d="M3.5 8.5l3 3 6-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <div className="toast__body">
        <p className="toast__title">You finished {nextStep.finished}</p>
        <p className="toast__lead">You can now start:</p>
        <ul className="toast__list">
          {nextStep.unlocked.map((task) => (
            <li key={task.id}>
              <Link className="toast__task" to={taskPath({ id: task.id, is_personal: false })}>
                <span>{task.title}</span>
                <svg
                  className="toast__chevron"
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M6 3.5l4.5 4.5L6 12.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <button type="button" className="toast__dismiss" aria-label="Dismiss" onClick={onDismiss}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
