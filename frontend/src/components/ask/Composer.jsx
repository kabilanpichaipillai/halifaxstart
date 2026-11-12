import { useState } from 'react';
import { MAX_QUESTION_LENGTH } from '../../validation/askQuestion';

/**
 * #57: the one-field box pinned to the bottom of the Ask screen. Enter sends, Shift+Enter adds a
 * line. The box and Send are disabled while an answer is loading.
 */
export default function Composer({ disabled, onSend }) {
  const [text, setText] = useState('');
  const blank = text.trim() === '';

  function submit(event) {
    event?.preventDefault();
    if (disabled || blank) return;
    if (onSend(text)) setText('');
  }

  function handleKeyDown(event) {
    // isComposing: Enter that confirms an IME word (e.g. Chinese input) must not send.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  }

  return (
    <form className="ask-composer" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="ask-question">
        Your question
      </label>
      <textarea
        id="ask-question"
        className="ask-composer__input"
        rows={1}
        maxLength={MAX_QUESTION_LENGTH}
        placeholder="Ask a question"
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <button
        type="submit"
        className="button button--primary ask-composer__send"
        disabled={disabled || blank}
      >
        Send
      </button>
    </form>
  );
}
