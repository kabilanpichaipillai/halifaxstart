/**
 * #57: where the answer will appear. While loading, a typing indicator; if it failed, a short
 * message with Retry (resends the same question); at the daily limit, a message without Retry.
 * #170: a question the server refused shows its reason, also without Retry.
 */
export default function PendingReply({ state, reason, onRetry }) {
  if (state === 'sending') {
    return (
      <li className="ask-message ask-message--assistant">
        <div className="ask-message__bubble ask-message__bubble--pending" role="status">
          <span className="ask-typing" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          Finding an answer…
        </div>
      </li>
    );
  }

  if (state === 'rejected') {
    return (
      <li className="ask-message ask-message--assistant">
        <p className="alert alert--warning" role="alert">
          {reason}
        </p>
      </li>
    );
  }

  if (state === 'limit') {
    return (
      <li className="ask-message ask-message--assistant">
        <p className="alert alert--warning" role="alert">
          You’ve reached today’s question limit. You can ask again tomorrow.
        </p>
      </li>
    );
  }

  return (
    <li className="ask-message ask-message--assistant">
      <div className="alert alert--error ask-message__error" role="alert">
        <span>Something went wrong</span>
        <button type="button" className="button button--secondary ask-message__retry" onClick={onRetry}>
          Retry
        </button>
      </div>
    </li>
  );
}
