import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, checklistApi } from '../api';

/**
 * #21: loads one of the signed-in student's personal tasks.
 * status: 'loading' | 'ready' | 'not_found' (404, or the id in the link isn't a number) | 'error'.
 */
export function usePersonalTask(rawId) {
  const id = /^\d+$/.test(rawId ?? '') ? Number(rawId) : null;
  const [state, setState] = useState({ status: id === null ? 'not_found' : 'loading', task: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (id === null) {
      setState({ status: 'not_found', task: null });
      return;
    }
    const request = ++latest.current;
    setState((previous) => ({ ...previous, status: 'loading' }));
    try {
      const task = await checklistApi.getPersonalTask(id);
      if (request === latest.current) setState({ status: 'ready', task });
    } catch (error) {
      if (request !== latest.current) return;
      const status = error instanceof ApiError && error.status === 404 ? 'not_found' : 'error';
      setState({ status, task: null });
    }
  }, [id]);

  useEffect(() => {
    load();
    return () => {
      // Ignore an answer that arrives after leaving the page.
      latest.current += 1;
    };
  }, [load]);

  return { ...state, retry: load };
}
