import { useEffect, useRef, useState } from 'react';
import { checklistApi } from '../api';
import {
  cleanComment,
  containsSin,
  FEEDBACK_COMMENT_MAX_LENGTH,
  FEEDBACK_SIN_REFUSAL,
} from '../validation/taskFeedback';

const THANKS = { kind: 'success', text: 'Thanks — we review feedback every week.' };
const SAVE_FAILED = { kind: 'error', text: "We couldn't save that. Please try again." };

function ThumbIcon({ down = false }) {
  return (
    <svg
      className={down ? 'task-feedback__icon task-feedback__icon--down' : 'task-feedback__icon'}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={
          'M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7a2 2 0 0 1 2.9 2.4L13 10h5.6' +
          'a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.4 21H7'
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// The student's earlier answer and saving a new one. Only the newest save may update the page
// (a quick second tap overtakes the first).
function useTaskFeedback(taskId) {
  const [loaded, setLoaded] = useState(false);
  // What the server has: { is_helpful, comment }.
  const [saved, setSaved] = useState({ is_helpful: null, comment: null });
  const [choice, setChoice] = useState(null);
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState(null);
  const latestSave = useRef(0);

  useEffect(() => {
    let active = true;
    checklistApi
      .getTaskFeedback(taskId)
      .then((answer) => {
        if (!active) return;
        setSaved(answer);
        setChoice(answer.is_helpful);
        setComment(answer.comment ?? '');
      })
      // The thumbs still work without the earlier answer; saving replaces it anyway.
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  async function save(answer) {
    const attempt = ++latestSave.current;
    try {
      const result = await checklistApi.saveTaskFeedback(taskId, answer);
      if (attempt !== latestSave.current) return null;
      setSaved(result);
      setMessage(THANKS);
      return result;
    } catch {
      if (attempt === latestSave.current) setMessage(SAVE_FAILED);
      return null;
    }
  }

  async function chooseThumb(isHelpful) {
    if (isHelpful === choice) return;
    const previous = choice;
    setChoice(isHelpful);
    setMessage(null);
    if (!(await save({ is_helpful: isHelpful, comment: saved.comment }))) setChoice(previous);
  }

  async function sendComment(event) {
    event.preventDefault();
    if (containsSin(comment)) {
      setMessage({ kind: 'error', text: FEEDBACK_SIN_REFUSAL });
      return;
    }
    const result = await save({ is_helpful: choice, comment: cleanComment(comment) });
    if (result) setComment(result.comment ?? '');
  }

  return { loaded, choice, comment, setComment, message, chooseThumb, sendComment };
}

function Thumbs({ choice, loaded, onChoose }) {
  return (
    <div className="task-feedback__thumbs" role="group" aria-labelledby="task-feedback-heading">
      <button
        type="button"
        className="task-feedback__thumb"
        aria-pressed={choice === true}
        disabled={!loaded}
        onClick={() => onChoose(true)}
      >
        <ThumbIcon />
        Yes
      </button>
      <button
        type="button"
        className="task-feedback__thumb"
        aria-pressed={choice === false}
        disabled={!loaded}
        onClick={() => onChoose(false)}
      >
        <ThumbIcon down />
        No
      </button>
    </div>
  );
}

function CommentForm({ comment, onChange, onSubmit }) {
  return (
    <form className="task-feedback__form" onSubmit={onSubmit} noValidate>
      <label className="field__label task-feedback__label" htmlFor="task-feedback-comment">
        Comment <span className="task-feedback__optional">(optional)</span>
      </label>
      <textarea
        id="task-feedback-comment"
        className="field__input task-feedback__comment"
        rows={3}
        maxLength={FEEDBACK_COMMENT_MAX_LENGTH}
        value={comment}
        aria-describedby="task-feedback-count"
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="task-feedback__actions">
        <span id="task-feedback-count" className="task-feedback__count">
          {comment.length}/{FEEDBACK_COMMENT_MAX_LENGTH}
        </span>
        <button type="submit" className="button button--secondary task-feedback__send">
          Send comment
        </button>
      </div>
    </form>
  );
}

/**
 * #59 "Was this helpful?" at the bottom of a library task page (never on personal tasks).
 * A thumb saves straight away; the optional comment (up to 500 characters) appears once a thumb
 * is chosen. One answer per student per task: the earlier one is shown on return, and saving
 * again replaces it, so a thumb change sends the saved comment with it.
 */
export default function TaskFeedback({ taskId }) {
  const feedback = useTaskFeedback(taskId);
  const { message } = feedback;

  return (
    <section className="task-page__section task-feedback" aria-labelledby="task-feedback-heading">
      <h2 id="task-feedback-heading" className="task-page__section-title">
        Was this helpful?
      </h2>
      <Thumbs choice={feedback.choice} loaded={feedback.loaded} onChoose={feedback.chooseThumb} />

      {feedback.choice !== null && (
        <CommentForm comment={feedback.comment} onChange={feedback.setComment} onSubmit={feedback.sendComment} />
      )}

      <p
        className={message ? `alert alert--${message.kind} task-feedback__message` : 'checklist__notice'}
        role="status"
      >
        {message?.text}
      </p>
    </section>
  );
}
