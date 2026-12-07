import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, assistantApi } from '../api';
import { TOO_MANY_REQUESTS, UNPROCESSABLE } from '../api/statusCodes';

const REFUSED_FALLBACK = 'This question can’t be sent. Please change it and try again.';

/**
 * Why a question didn't get an answer. 'limit' (429): only tomorrow helps, so no Retry.
 * 'rejected' (422): the server refused it (e.g. it held a SIN, #170); its reason is shown and
 * resending the same text can't work. Anything else (server down, no connection): 'failed', Retry.
 */
function failedQuestion(question, error) {
  const status = error instanceof ApiError ? error.status : null;
  if (status === TOO_MANY_REQUESTS) return { question, state: 'limit' };
  if (status === UNPROCESSABLE) return { question, state: 'rejected', reason: refusalReason(error) };
  return { question, state: 'failed' };
}

// The server's own reason, or a general one when it sent none ('Request failed' is ApiError's default).
function refusalReason(error) {
  return error.message && error.message !== 'Request failed' ? error.message : REFUSED_FALLBACK;
}

/**
 * #57 Ask screen state. The server keeps the conversation (#170), so it reopens on return.
 *
 * status: 'loading' | 'ready' | 'error' (the conversation itself couldn't be loaded).
 * pending: the question on its way, shown under the saved messages until the answer arrives:
 *   null | { question, state: 'sending' | 'failed' | 'limit' | 'rejected', reason? }.
 *   'failed' offers Retry with the same question; 'limit' and 'rejected' don't (see above).
 * newConversationFailed: starting a new conversation didn't work; the old one stays on screen.
 */
export function useConversation() {
  const [status, setStatus] = useState('loading');
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState(null);
  const [newConversationFailed, setNewConversationFailed] = useState(false);
  // Ignore answers that arrive after leaving the page.
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const conversation = await assistantApi.getConversation();
      if (!mounted.current) return;
      setMessages(conversation.messages);
      setStatus('ready');
    } catch {
      if (mounted.current) setStatus('error');
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const sending = pending?.state === 'sending';

  async function ask(question) {
    setPending({ question, state: 'sending' });
    setNewConversationFailed(false);
    try {
      const result = await assistantApi.askQuestion(question);
      if (!mounted.current) return;
      setMessages((previous) => [...previous, result.question, result.answer]);
      setPending(null);
    } catch (error) {
      if (mounted.current) setPending(failedQuestion(question, error));
    }
  }

  /** Sends `text`; returns false (and does nothing) when it's blank or an answer is loading. */
  function send(text) {
    const question = text.trim();
    if (!question || sending) return false;
    ask(question);
    return true;
  }

  function retry() {
    if (pending?.state === 'failed') ask(pending.question);
  }

  async function startNew() {
    if (sending) return;
    setNewConversationFailed(false);
    try {
      await assistantApi.startNewConversation();
      if (!mounted.current) return;
      setMessages([]);
      setPending(null);
    } catch {
      if (mounted.current) setNewConversationFailed(true);
    }
  }

  return { status, messages, pending, sending, newConversationFailed, send, retry, startNew, reload: load };
}
