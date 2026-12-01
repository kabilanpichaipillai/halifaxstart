import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Loader from '../components/Loader';
import { feedbackAdminApi } from '../admin-api/index.js';
import { formatPercent } from '../admin/feedback';

function FeedbackTable({ label, rows }) {
  return (
    <div className="admin-card">
      <table className="admin-table admin-feedback__table" aria-label={label}>
        <thead>
          <tr>
            <th>Task</th>
            <th className="admin-feedback__num">Thumbs up</th>
            <th className="admin-feedback__num">Thumbs down</th>
            <th className="admin-feedback__num">% helpful</th>
            <th className="admin-feedback__num">Comments</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.task.id}>
              <td>
                <Link className="admin-name admin-feedback__task" to={`/admin/feedback/${row.task.id}`}>
                  {row.task.title}
                </Link>
                {!row.is_active && (
                  <span className="admin-pill admin-pill--off admin-feedback__off">Turned off</span>
                )}
              </td>
              <td className="admin-feedback__num">{row.helpful}</td>
              <td className="admin-feedback__num">{row.not_helpful}</td>
              <td className="admin-feedback__num">{formatPercent(row.percent_helpful)}</td>
              <td className="admin-feedback__num">{row.comment_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="admin-empty">No tasks here yet.</p>}
    </div>
  );
}

/**
 * #49 (A6) Admin → Feedback: tasks ranked by how unhelpful students found them (#59 answers),
 * worst first, and the tasks with too few responses to rank in their own list.
 */
export default function AdminFeedbackPage() {
  const [ranking, setRanking] = useState(null);
  const [status, setStatus] = useState('loading');

  const load = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    feedbackAdminApi
      .getFeedbackRanking()
      .then((data) => {
        if (cancelled) return;
        setRanking(data);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(load, [load]);

  return (
    <div>
      <div className="admin-heading">
        <h1>Feedback</h1>
        {status === 'ready' && (
          <span className="admin-count">{ranking.ranked.length} ranked</span>
        )}
      </div>
      <p className="admin-muted admin-feedback__intro">
        What students said in &ldquo;Was this helpful?&rdquo;, least helpful first. Open a task to
        read its comments; they never say who wrote them.
      </p>

      {status === 'loading' && <Loader label="Loading feedback…" />}
      {status === 'error' && (
        <div className="admin-error">
          <p role="alert">Could not load feedback.</p>
          <button type="button" className="admin-btn admin-btn--light" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {status === 'ready' && (
        <>
          <FeedbackTable label="Ranking" rows={ranking.ranked} />

          <section className="admin-feedback__waiting" aria-labelledby="feedback-waiting-heading">
            <h2 id="feedback-waiting-heading">Not enough data yet</h2>
            <p className="admin-muted">
              Fewer than {ranking.min_responses} responses, so not ranked yet.
            </p>
            <FeedbackTable label="Not enough data yet" rows={ranking.not_enough_data} />
          </section>
        </>
      )}
    </div>
  );
}
