import { useEffect, useRef } from 'react';
import Loader from '../components/Loader';
import Composer from '../ask/Composer';
import MessageBubble from '../ask/MessageBubble';
import PendingReply from '../ask/PendingReply';
import StarterQuestions from '../ask/StarterQuestions';
import { useConversation } from '../hooks/useConversation';

// The saved messages, then the question on its way with its reply (loading, failed, limit or refused).
function Conversation({ messages, pending, onRetry }) {
  return (
    <ol className="ask__messages" role="log" aria-label="Conversation">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      {pending && (
        <>
          {/* A refused question isn't repeated on screen: it may hold a SIN (#170). */}
          {pending.state !== 'rejected' && <MessageBubble message={{ role: 'student', text: pending.question }} />}
          <PendingReply state={pending.state} reason={pending.reason} onRetry={onRetry} />
        </>
      )}
    </ol>
  );
}

/**
 * #57 Ask screen: a plain chat. Starter questions on an empty conversation, message bubbles with
 * source chips, a box pinned to the bottom, and "New conversation" at the top. The conversation
 * lives on the server, so it is still there when the student comes back.
 */
export default function AskPage() {
  const { status, messages, pending, sending, newConversationFailed, send, retry, startNew, reload } =
    useConversation();
  const end = useRef(null);

  // Keep the newest message (or the loading/error reply) in view, just above the box.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, pending]);

  if (status === 'loading') return <Loader label="Loading your conversation…" />;

  if (status === 'error') {
    return (
      <div className="ask">
        <h1 className="screen__title">Ask</h1>
        <p className="alert alert--error" role="alert">
          We couldn’t load your conversation.
        </p>
        <button type="button" className="button button--secondary ask__retry" onClick={reload}>
          Retry
        </button>
      </div>
    );
  }

  const empty = messages.length === 0 && !pending;

  return (
    <div className="ask">
      <header className="ask__header">
        <h1 className="screen__title ask__title">Ask</h1>
        <button
          type="button"
          className="button button--secondary ask__new"
          onClick={startNew}
          disabled={sending}
        >
          <span aria-hidden="true">+ </span>New conversation
        </button>
      </header>
      {newConversationFailed && (
        <p className="alert alert--error" role="alert">
          We couldn’t start a new conversation. Please try again.
        </p>
      )}

      {empty ? (
        <StarterQuestions onPick={send} />
      ) : (
        <Conversation messages={messages} pending={pending} onRetry={retry} />
      )}
      <div ref={end} className="ask__end" />

      <Composer disabled={sending} onSend={send} />
    </div>
  );
}
