import SourceChips from './SourceChips';

/**
 * #57: the student's messages on the right, the assistant's on the left with the tasks and places
 * the answer came from. Text is rendered as plain text, never as HTML.
 */
export default function MessageBubble({ message }) {
  const fromStudent = message.role === 'student';
  return (
    <li className={`ask-message ask-message--${fromStudent ? 'student' : 'assistant'}`}>
      <span className="visually-hidden">{fromStudent ? 'You:' : 'HfxStart:'}</span>
      <p className="ask-message__bubble">{message.text}</p>
      {!fromStudent && <SourceChips sources={message.sources} />}
    </li>
  );
}
