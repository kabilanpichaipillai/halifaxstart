import { useState } from 'react';
import { checklistApi } from '../api';
import {
  cleanComment,
  REPORT_COMMENT_MAX_LENGTH,
  REPORT_REASONS,
  reportProblemError,
} from '../validation/problemReport';

const THANKS = "Thanks, we'll look into it.";
const SEND_FAILED = "We couldn't send that. Please try again.";

// The closed state: the link, and the thanks once a report was sent.
function ReportLink({ sent, onOpen }) {
  return (
    <div className="report-problem">
      <button type="button" className="link-button report-problem__open" onClick={onOpen}>
        Report a problem
      </button>
      {/* Always rendered, so screen readers announce the thanks when it appears. */}
      <p className={sent ? 'alert alert--success report-problem__message' : 'checklist__notice'} role="status">
        {sent && THANKS}
      </p>
    </div>
  );
}

function ReasonChoices({ reason, onChoose }) {
  return (
    <fieldset className="report-problem__reasons">
      <legend className="field__label">What&apos;s wrong?</legend>
      {REPORT_REASONS.map((option) => (
        <label key={option.value} className="report-problem__reason">
          <input
            type="radio"
            name="report-reason"
            value={option.value}
            checked={reason === option.value}
            onChange={() => onChoose(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

function CommentField({ reason, comment, onChange }) {
  return (
    <>
      <label className="field__label" htmlFor="report-problem-comment">
        Comment{' '}
        <span className="task-feedback__optional">{reason === 'other' ? '(required)' : '(optional)'}</span>
      </label>
      <textarea
        id="report-problem-comment"
        className="field__input task-feedback__comment"
        rows={3}
        maxLength={REPORT_COMMENT_MAX_LENGTH}
        value={comment}
        aria-describedby="report-problem-count"
        onChange={(event) => onChange(event.target.value)}
      />
      <span id="report-problem-count" className="task-feedback__count report-problem__count">
        {comment.length}/{REPORT_COMMENT_MAX_LENGTH}
      </span>
    </>
  );
}

/**
 * #111 "Report a problem" at the very end of a library task page (never on personal tasks).
 * A link opens the form: one of five reasons and a comment, required for Other. Reporting the
 * same task again updates the student's open report (the backend does that, not the page).
 */
export default function ReportProblem({ taskId }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  function start() {
    setOpen(true);
    setSent(false);
  }

  function close() {
    setOpen(false);
    setReason(null);
    setComment('');
    setError(null);
  }

  async function send(event) {
    event.preventDefault();
    const problem = reportProblemError({ reason, comment });
    if (problem) {
      setError(problem);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await checklistApi.reportProblem(taskId, { reason, comment: cleanComment(comment) });
      close();
      setSent(true);
    } catch {
      setError(SEND_FAILED);
    } finally {
      setSending(false);
    }
  }

  if (!open) return <ReportLink sent={sent} onOpen={start} />;

  return (
    <form
      className="report-problem report-problem__form"
      aria-labelledby="report-problem-heading"
      onSubmit={send}
      noValidate
    >
      <h2 id="report-problem-heading" className="task-page__section-title">
        Report a problem
      </h2>
      <ReasonChoices reason={reason} onChoose={setReason} />
      <CommentField reason={reason} comment={comment} onChange={setComment} />

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      <div className="report-problem__actions">
        <button type="button" className="button button--secondary" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={sending}>
          Send report
        </button>
      </div>
    </form>
  );
}
