import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Loader from '../components/Loader';
import { PencilIcon } from './AdminIcons';
import { ApiError } from '../api';
import { feedbackAdminApi } from '../admin-api';
import { formatCommentDate, formatPercent } from '../admin/feedback';
import { NOT_FOUND } from '../api/statusCodes';
import { LoadError } from '../admin/ListParts';

// "25% helpful" (or no responses yet) and the thumbs counts.
function FeedbackTotals({ detail }) {
  return (
    <div className="admin-card admin-feedback__totals">
      <p className="admin-feedback__percent">
        {detail.percent_helpful === null
          ? 'No responses yet'
          : `${formatPercent(detail.percent_helpful)} helpful`}
      </p>
      <p className="admin-muted">
        {detail.helpful} thumbs up · {detail.not_helpful} thumbs down · {detail.responses}{' '}
        {detail.responses === 1 ? 'response' : 'responses'}
      </p>
    </div>
  );
}

// The comments, newest first, or a note when there are none.
function FeedbackComments({ comments }) {
  if (comments.length === 0) return <p className="admin-empty">No comments yet.</p>;
  return (
    <ul className="admin-feedback__comments" aria-labelledby="feedback-comments-heading">
      {comments.map((item, index) => (
        // No id on purpose: comments carry nothing that could point back to a student.
        <li key={`${item.updated_at}-${index}`} className="admin-card admin-feedback__comment">
          <div className="admin-feedback__meta">
            <span
              className={`admin-pill ${item.is_helpful ? 'admin-pill--on' : 'admin-feedback__pill--down'}`}
            >
              {item.is_helpful ? 'Helpful' : 'Not helpful'}
            </span>
            <time className="admin-muted" dateTime={item.updated_at}>
              {formatCommentDate(item.updated_at)}
            </time>
          </div>
          <p>{item.comment}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * #49 (A6): one task's Was this helpful? totals and all its comments, newest first. Comments
 * are anonymous (the API never says who wrote them). "Open in editor" goes to the task's A1 editor.
 */
export default function AdminFeedbackTaskPage() {
  const { taskId } = useParams();
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState('loading');

  const load = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    feedbackAdminApi
      .getTaskFeedbackDetail(Number(taskId))
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setStatus(error instanceof ApiError && error.status === NOT_FOUND ? 'not_found' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  useEffect(load, [load]);

  const back = (
    <Link className="admin-back" to="/admin/feedback">
      <span aria-hidden="true">‹&nbsp;</span>All feedback
    </Link>
  );

  if (status === 'loading') return <Loader label="Loading the task's feedback…" />;
  if (status === 'not_found') {
    return (
      <div>
        {back}
        <p>This task has no feedback page.</p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div>
        {back}
        <LoadError message="Could not load this task's feedback." onRetry={load} />
      </div>
    );
  }

  return (
    <div>
      {back}
      <div className="admin-heading admin-feedback__heading">
        <h1>{detail.task.title}</h1>
        <Link className="admin-btn admin-btn--light" to={`/admin/tasks/${detail.task.id}`}>
          <PencilIcon />
          Open in editor
        </Link>
      </div>

      <FeedbackTotals detail={detail} />

      <h2 id="feedback-comments-heading">Comments</h2>
      <FeedbackComments comments={detail.comments} />
    </div>
  );
}
